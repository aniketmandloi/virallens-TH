import type { Citation } from "../citations.ts";
import { inTransaction, pool } from "../database.ts";
import {
  deleteReplacedChunks,
  insertChunks,
  type EmbeddedChunk,
} from "./chunks.ts";

type UploadedFile = {
  versionId: string;
  name: string;
  blobPathname: string;
  mimeType: string;
  sizeBytes: number;
};

// A version that a newer one replaced. Its file is deleted, and its row stays for old citations.
const isReplaced = `v."version" < (
  SELECT c."version" FROM "document" d
  JOIN "document_version" c ON c."id" = d."current_version_id"
  WHERE d."id" = v."document_id"
)`;

export async function getStoredBytes(userId: string) {
  const { rows } = await pool.query<{ total: number }>(
    `SELECT coalesce(sum("size_bytes"), 0)::integer AS "total"
     FROM "document_version" v
     WHERE "user_id" = $1 AND (${isReplaced}) IS NOT TRUE`,
    [userId],
  );
  return rows[0].total;
}

export async function createDocument(userId: string, file: UploadedFile) {
  await pool.query(
    `WITH "new_document" AS (
       INSERT INTO "document" ("user_id", "name") VALUES ($1, $3) RETURNING "id"
     )
     INSERT INTO "document_version"
       ("id", "document_id", "user_id", "version", "blob_pathname", "mime_type", "size_bytes")
     SELECT $2, "id", $1, 1, $4, $5, $6 FROM "new_document"`,
    [
      userId,
      file.versionId,
      file.name,
      file.blobPathname,
      file.mimeType,
      file.sizeBytes,
    ],
  );
}

// False when the user has no such document.
export async function addVersion(
  userId: string,
  documentId: string,
  file: UploadedFile,
) {
  const { rowCount } = await pool.query(
    `INSERT INTO "document_version"
       ("id", "document_id", "user_id", "version", "blob_pathname", "mime_type", "size_bytes")
     SELECT $3, d."id", $1, max(v."version") + 1, $4, $5, $6
     FROM "document" d JOIN "document_version" v ON v."document_id" = d."id"
     WHERE d."user_id" = $1 AND d."id" = $2
     GROUP BY d."id"`,
    [
      userId,
      documentId,
      file.versionId,
      file.blobPathname,
      file.mimeType,
      file.sizeBytes,
    ],
  );
  return rowCount === 1;
}

// A refusal counts too, because it keeps the closest passages it showed.
function citesDocument(documentId: string) {
  return `m."citations" @> jsonb_build_array(jsonb_build_object('documentId', ${documentId}))`;
}

type VersionState = {
  version: number;
  status: "processing" | "ready" | "failed";
  failureReason: string | null;
};

// `newVersion` is a later upload that hasn't replaced the version described here.
type DocumentSummary = VersionState & {
  id: string;
  name: string;
  versionId: string;
  pageCount: number | null;
  unsearchablePages: number[];
  updatedAt: Date;
  newVersion: VersionState | null;
  citingReplies: number;
};

const summaryColumns = `d."id", d."name", v."id" AS "versionId", v."version", v."status",
  v."failure_reason" AS "failureReason", v."page_count" AS "pageCount",
  v."unsearchable_pages" AS "unsearchablePages",
  d."updated_at" AS "updatedAt", row_to_json(n) AS "newVersion",
  (SELECT count(*)::integer FROM "message" m
   WHERE m."user_id" = $1 AND ${citesDocument('d."id"')}) AS "citingReplies"`;

// Describes each document by its current version, or by its latest while none is ready yet.
const describedDocuments = `"document" d
  JOIN LATERAL (
    SELECT * FROM "document_version"
    WHERE "document_id" = d."id" AND "user_id" = $1
    ORDER BY "id" IS NOT DISTINCT FROM d."current_version_id" DESC, "version" DESC
    LIMIT 1
  ) v ON true
  LEFT JOIN LATERAL (
    SELECT "version", "status", "failure_reason" AS "failureReason"
    FROM "document_version"
    WHERE "document_id" = d."id" AND "user_id" = $1 AND "version" > v."version"
    ORDER BY "version" DESC LIMIT 1
  ) n ON true`;

export async function listDocuments(userId: string) {
  const { rows } = await pool.query<DocumentSummary>(
    `SELECT ${summaryColumns} FROM ${describedDocuments}
     WHERE d."user_id" = $1
     ORDER BY d."created_at" DESC`,
    [userId],
  );
  return rows;
}

// Writing an overview can die without saying so. A function runs for at most 5 minutes, and the
// rest of the time is for a slow upload. `stalledReason` is then why there is no overview.
export async function findDocument(
  userId: string,
  documentId: string,
  stalledReason: string,
) {
  const { rows } = await pool.query<
    DocumentSummary & {
      overview: string | null;
      overviewCitations: Citation[] | null;
      suggestedQuestions: string[] | null;
      overviewFailureReason: string | null;
    }
  >(
    `SELECT ${summaryColumns}, v."overview",
       v."overview_citations" AS "overviewCitations",
       v."suggested_questions" AS "suggestedQuestions",
       CASE WHEN v."overview" IS NULL THEN coalesce(
         v."overview_failure_reason",
         CASE WHEN v."created_at" < now() - interval '15 minutes' THEN $3 END
       ) END AS "overviewFailureReason"
     FROM ${describedDocuments}
     WHERE d."user_id" = $1 AND d."id" = $2`,
    [userId, documentId, stalledReason],
  );
  return rows.at(0);
}

export async function saveOverview(
  userId: string,
  versionId: string,
  overview: { text: string; citations: Citation[]; questions: string[] },
) {
  await pool.query(
    `UPDATE "document_version"
     SET "overview" = $3, "overview_citations" = $4, "suggested_questions" = $5
     WHERE "user_id" = $1 AND "id" = $2`,
    [
      userId,
      versionId,
      overview.text,
      JSON.stringify(overview.citations),
      overview.questions,
    ],
  );
}

export async function saveOverviewFailure(
  userId: string,
  versionId: string,
  reason: string,
) {
  await pool.query(
    `UPDATE "document_version" SET "overview_failure_reason" = $3
     WHERE "user_id" = $1 AND "id" = $2`,
    [userId, versionId, reason],
  );
}

export async function findProcessingVersion(userId: string, versionId: string) {
  const { rows } = await pool.query<{
    documentId: string;
    documentName: string;
    blobPathname: string;
  }>(
    `SELECT d."id" AS "documentId", d."name" AS "documentName",
       v."blob_pathname" AS "blobPathname"
     FROM "document_version" v
     JOIN "document" d ON d."id" = v."document_id" AND d."user_id" = $1
     WHERE v."user_id" = $1 AND v."id" = $2 AND v."status" = 'processing'`,
    [userId, versionId],
  );
  return rows.at(0);
}

export async function findFile(
  userId: string,
  documentId: string,
  versionId: string,
) {
  const { rows } = await pool.query<{
    name: string;
    blobPathname: string;
    mimeType: string;
  }>(
    `SELECT d."name", v."blob_pathname" AS "blobPathname", v."mime_type" AS "mimeType"
     FROM "document_version" v
     JOIN "document" d ON d."id" = v."document_id" AND d."user_id" = $1
     WHERE v."user_id" = $1 AND v."document_id" = $2 AND v."id" = $3
       AND (${isReplaced}) IS NOT TRUE`,
    [userId, documentId, versionId],
  );
  return rows.at(0);
}

export async function ownsDocuments(userId: string, documentIds: string[]) {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM "document" WHERE "user_id" = $1 AND "id" = ANY($2)`,
    [userId, documentIds],
  );
  return rowCount === new Set(documentIds).size;
}

export async function listBlobPathnames(userId: string) {
  const { rows } = await pool.query<{ blobPathname: string }>(
    `SELECT "blob_pathname" AS "blobPathname"
     FROM "document_version" WHERE "user_id" = $1`,
    [userId],
  );
  return rows.map(({ blobPathname }) => blobPathname);
}

export async function listDocumentBlobPathnames(
  userId: string,
  documentId: string,
) {
  const { rows } = await pool.query<{ blobPathname: string }>(
    `SELECT "blob_pathname" AS "blobPathname"
     FROM "document_version" WHERE "user_id" = $1 AND "document_id" = $2`,
    [userId, documentId],
  );
  return rows.map(({ blobPathname }) => blobPathname);
}

// Versions and chunks go with the document. Deleting it first makes the replies that are being
// saved meanwhile either visible here or aware that it is gone.
export async function deleteDocument(userId: string, documentId: string) {
  await inTransaction(async (client) => {
    await client.query(
      `DELETE FROM "document" WHERE "user_id" = $1 AND "id" = $2`,
      [userId, documentId],
    );
    await client.query(
      `UPDATE "message" m SET "status" = 'removed', "text" = '', "citations" = '[]'
       WHERE m."user_id" = $1 AND ${citesDocument("$2::uuid")}`,
      [userId, documentId],
    );
  });
}

// False when the version is no longer processing, because it finished or was deleted.
export async function markVersionFailed(
  userId: string,
  versionId: string,
  reason: string,
) {
  const { rowCount } = await pool.query(
    `UPDATE "document_version" SET "status" = 'failed', "failure_reason" = $3
     WHERE "user_id" = $1 AND "id" = $2 AND "status" = 'processing'`,
    [userId, versionId, reason],
  );
  return rowCount === 1;
}

// Processing that crashed or timed out can't mark its own version failed. A function runs for at
// most 5 minutes, and the rest of the time is for a slow upload.
export async function markStalledVersionsFailed(
  userId: string,
  reason: string,
) {
  await pool.query(
    `UPDATE "document_version" SET "status" = 'failed', "failure_reason" = $2
     WHERE "user_id" = $1 AND "status" = 'processing'
       AND "created_at" < now() - interval '15 minutes'`,
    [userId, reason],
  );
}

// Makes the version current, in place of the older ones, and returns the files that were theirs.
// Does nothing when the version is no longer processing, so two runs never store chunks twice.
export async function markVersionReady(
  userId: string,
  versionId: string,
  result: {
    pageCount: number | null;
    unsearchablePages: number[];
    chunks: EmbeddedChunk[];
  },
) {
  return inTransaction(async (client) => {
    // Locks the document before the version, as deleting it does, so the two can't deadlock.
    await client.query(
      `SELECT 1 FROM "document" d
       JOIN "document_version" v ON v."document_id" = d."id"
       WHERE d."user_id" = $1 AND v."id" = $2 FOR UPDATE OF d`,
      [userId, versionId],
    );
    const { rows } = await client.query<{ documentId: string }>(
      `UPDATE "document_version"
       SET "status" = 'ready', "page_count" = $3, "unsearchable_pages" = $4
       WHERE "user_id" = $1 AND "id" = $2 AND "status" = 'processing'
       RETURNING "document_id" AS "documentId"`,
      [userId, versionId, result.pageCount, result.unsearchablePages],
    );
    const version = rows.at(0);
    if (!version) return [];

    const { documentId } = version;
    await deleteReplacedChunks(userId, client, documentId, versionId);
    await insertChunks(userId, client, documentId, versionId, result.chunks);
    await client.query(
      `UPDATE "document" SET "current_version_id" = $3, "updated_at" = now()
       WHERE "user_id" = $1 AND "id" = $2`,
      [userId, documentId, versionId],
    );
    // An older version that is still processing stops here, so it can't become current later.
    const { rows: replaced } = await client.query<{ blobPathname: string }>(
      `UPDATE "document_version" v
       SET "status" = CASE "status" WHEN 'processing' THEN 'failed' ELSE "status" END,
         "failure_reason" = CASE "status"
           WHEN 'processing' THEN 'A newer version replaced this one.'
           ELSE "failure_reason" END
       WHERE "user_id" = $1 AND "document_id" = $2 AND ${isReplaced}
       RETURNING "blob_pathname" AS "blobPathname"`,
      [userId, documentId],
    );
    return replaced.map(({ blobPathname }) => blobPathname);
  });
}
