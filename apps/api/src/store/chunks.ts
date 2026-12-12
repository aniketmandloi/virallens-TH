import type { PoolClient } from "pg";
import { pool } from "../database.ts";
import type { Section } from "../extraction/section.ts";

export type EmbeddedChunk = Section & { embedding: number[] };

export async function insertChunks(
  userId: string,
  client: PoolClient,
  documentId: string,
  versionId: string,
  chunks: EmbeddedChunk[],
) {
  await client.query(
    `INSERT INTO "chunk" ("user_id", "document_id", "version_id", "position",
       "page_index", "page_label", "heading", "text", "embedding")
     SELECT v."user_id", v."document_id", v."id", c."ordinality" - 1,
       c."page_index", c."page_label", c."heading", c."text", c."embedding"::vector
     FROM "document_version" v,
       unnest($4::integer[], $5::text[], $6::text[], $7::text[], $8::text[])
         WITH ORDINALITY AS c ("page_index", "page_label", "heading", "text", "embedding")
     WHERE v."user_id" = $1 AND v."document_id" = $2 AND v."id" = $3`,
    [
      userId,
      documentId,
      versionId,
      chunks.map((chunk) => chunk.pageIndex),
      chunks.map((chunk) => chunk.pageLabel),
      chunks.map((chunk) => chunk.heading),
      chunks.map((chunk) => chunk.text),
      chunks.map((chunk) => JSON.stringify(chunk.embedding)),
    ],
  );
}

export async function deleteReplacedChunks(
  userId: string,
  client: PoolClient,
  documentId: string,
  currentVersionId: string,
) {
  await client.query(
    `DELETE FROM "chunk"
     WHERE "user_id" = $1 AND "document_id" = $2 AND "version_id" <> $3`,
    [userId, documentId, currentVersionId],
  );
}

export type Passage = Section & {
  chunkId: string;
  documentId: string;
  versionId: string;
  version: number;
  documentName: string;
  mimeType: string;
};

// The ids of the only documents to search. Null means all of them, and an empty list none.
export type DocumentFilter = string[] | null;

const maxPassages = 20;

const passageColumns = `c."id" AS "chunkId", c."document_id" AS "documentId",
  c."version_id" AS "versionId", v."version", d."name" AS "documentName",
  v."mime_type" AS "mimeType", c."page_index" AS "pageIndex",
  c."page_label" AS "pageLabel", c."heading", c."text"`;

const currentChunks = `"chunk" c
  JOIN "document" d ON d."current_version_id" = c."version_id" AND d."user_id" = $1
  JOIN "document_version" v ON v."id" = c."version_id" AND v."user_id" = $1`;

const isInFilter = `($3::uuid[] IS NULL OR c."document_id" = ANY($3))`;

// The passages that an overview is written from, spread evenly from start to end. None when the
// version isn't a current one that still needs an overview.
export async function findOverviewPassages(
  userId: string,
  versionId: string,
  count: number,
) {
  const { rows } = await pool.query<Passage>(
    `SELECT ${passageColumns}
     FROM ${currentChunks}
     WHERE c."user_id" = $1 AND c."version_id" = $2 AND v."overview" IS NULL
       AND c."position" IN (
         SELECT round("index" * (
           SELECT max("position") FROM "chunk" WHERE "user_id" = $1 AND "version_id" = $2
         ) / ($3 - 1.0))
         FROM generate_series(0, $3 - 1) "index"
       )
     ORDER BY c."position"`,
    [userId, versionId, count],
  );
  return rows;
}

// Sorting by the computed similarity keeps Postgres off the HNSW index, which finds the closest
// chunks of every user first and can leave this one with none.
export async function findSimilarPassages(
  userId: string,
  embedding: number[],
  documentFilter: DocumentFilter,
) {
  const { rows } = await pool.query<Passage & { similarity: number }>(
    `SELECT ${passageColumns}, 1 - (c."embedding" <=> $2::vector) AS "similarity"
     FROM ${currentChunks}
     WHERE c."user_id" = $1 AND ${isInFilter}
     ORDER BY "similarity" DESC LIMIT ${maxPassages}`,
    [userId, JSON.stringify(embedding), documentFilter],
  );
  return rows.map(({ similarity, ...passage }) => ({ similarity, passage }));
}

export async function findMatchingPassages(
  userId: string,
  question: string,
  documentFilter: DocumentFilter,
) {
  const { rows } = await pool.query<Passage>(
    `SELECT ${passageColumns}
     FROM ${currentChunks}, websearch_to_tsquery('english', $2) "query"
     WHERE c."user_id" = $1 AND ${isInFilter} AND c."tsv" @@ "query"
     ORDER BY ts_rank_cd(c."tsv", "query") DESC LIMIT ${maxPassages}`,
    [userId, question, documentFilter],
  );
  return rows;
}

export async function findPageTexts(userId: string, chunkIds: string[]) {
  if (chunkIds.length === 0) return [];
  const { rows } = await pool.query<{ chunkId: string; text: string }>(
    `SELECT "found"."id" AS "chunkId",
       string_agg(c."text", '' ORDER BY c."position") AS "text"
     FROM ${currentChunks}
     JOIN "chunk" "found" ON "found"."version_id" = c."version_id"
       AND "found"."page_index" = c."page_index" AND "found"."user_id" = $1
     WHERE c."user_id" = $1 AND "found"."id" = ANY($2::uuid[])
     GROUP BY "found"."id"`,
    [userId, chunkIds],
  );
  return rows;
}
