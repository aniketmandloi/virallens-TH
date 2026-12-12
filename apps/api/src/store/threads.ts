import { randomUUID } from "node:crypto";
import type { Citation } from "../citations.ts";
import { pool } from "../database.ts";
import type { DocumentFilter } from "./chunks.ts";

export type Reply = {
  status: "answer" | "refusal";
  text: string;
  citations: Citation[];
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  status: Reply["status"] | "removed" | null;
  // `replacedBy` is the number of the version now current, when it isn't the cited one.
  citations: (Citation & { replacedBy: number | null })[];
  createdAt: Date;
};

// Needs the user's id as $1.
const messageColumns = `"id", "role", "text", "status", "created_at" AS "createdAt",
  (SELECT coalesce(
     jsonb_agg("cited" || jsonb_build_object('replacedBy', v."version") ORDER BY "order"), '[]')
   FROM jsonb_array_elements("message"."citations") WITH ORDINALITY AS c ("cited", "order")
   LEFT JOIN "document" d
     ON d."id" = ("cited"->>'documentId')::uuid AND d."user_id" = $1
   LEFT JOIN "document_version" v
     ON v."id" = d."current_version_id" AND v."version" > ("cited"->>'version')::integer
  ) AS "citations"`;

// Stores both messages, or neither, in the thread that `target` creates or selects. Its
// parameters are $1 to $3, then `targetValues` from $8. A reply that cites a document deleted
// while it was being written is stored as removed.
async function saveTurn(
  target: string,
  userId: string,
  threadId: string,
  question: string,
  reply: Reply,
  ...targetValues: DocumentFilter[]
) {
  const { rows } = await pool.query<Message>(
    `WITH "target" AS (${target}),
     "cited" AS (
       SELECT "id" FROM "document"
       WHERE "user_id" = $1 AND "id" = ANY ($7::uuid[]) FOR KEY SHARE
     ),
     "reply" AS (
       SELECT count(*) = cardinality($7::uuid[]) AS "isKept" FROM "cited"
     )
     INSERT INTO "message" ("thread_id", "user_id", "role", "text", "status", "citations")
     SELECT "target"."id", $1, m."role", m."text", m."status", m."citations"
     FROM "target", "reply", LATERAL (VALUES
       (1, 'user', $3, NULL, '[]'::jsonb),
       (2, 'assistant',
         CASE WHEN "isKept" THEN $4 ELSE '' END,
         CASE WHEN "isKept" THEN $5 ELSE 'removed' END,
         CASE WHEN "isKept" THEN $6::jsonb ELSE '[]' END)
     ) AS m ("order", "role", "text", "status", "citations")
     ORDER BY m."order"
     RETURNING ${messageColumns}`,
    [
      userId,
      threadId,
      question,
      reply.text,
      reply.status,
      JSON.stringify(reply.citations),
      [...new Set(reply.citations.map(({ documentId }) => documentId))],
      ...targetValues,
    ],
  );
  return rows;
}

export async function createThread(
  userId: string,
  question: string,
  documentFilter: DocumentFilter,
  reply: Reply,
) {
  const id = randomUUID();
  const messages = await saveTurn(
    `INSERT INTO "thread" ("id", "user_id", "title", "document_filter")
     VALUES ($2, $1, $3, $8) RETURNING "id"`,
    userId,
    id,
    question,
    reply,
    documentFilter,
  );
  return { id, title: question, documentFilter, messages };
}

// Undefined when the thread was deleted while its question was being answered.
export async function extendThread(
  userId: string,
  threadId: string,
  question: string,
  reply: Reply,
) {
  const messages = await saveTurn(
    `SELECT "id" FROM "thread" WHERE "user_id" = $1 AND "id" = $2`,
    userId,
    threadId,
    question,
    reply,
  );
  return messages.length > 0 ? messages : undefined;
}

export async function findThread(userId: string, threadId: string) {
  const { rows } = await pool.query<{
    id: string;
    title: string;
    documentFilter: DocumentFilter;
  }>(
    `SELECT "id", "title", "document_filter" AS "documentFilter"
     FROM "thread" WHERE "user_id" = $1 AND "id" = $2`,
    [userId, threadId],
  );
  return rows.at(0);
}

export async function listMessages(userId: string, threadId: string) {
  const { rows } = await pool.query<Message>(
    `SELECT ${messageColumns} FROM "message"
     WHERE "user_id" = $1 AND "thread_id" = $2 ORDER BY "position"`,
    [userId, threadId],
  );
  return rows;
}

export async function listThreads(userId: string) {
  const { rows } = await pool.query<{ id: string; title: string }>(
    `SELECT "id", "title" FROM "thread" WHERE "user_id" = $1
     ORDER BY "created_at" DESC`,
    [userId],
  );
  return rows;
}

export async function deleteThread(userId: string, threadId: string) {
  const { rowCount } = await pool.query(
    `DELETE FROM "thread" WHERE "user_id" = $1 AND "id" = $2`,
    [userId, threadId],
  );
  return rowCount === 1;
}
