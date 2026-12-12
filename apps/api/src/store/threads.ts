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
  citations: Citation[];
  createdAt: Date;
};

const messageColumns = `"id", "role", "text", "status", "citations", "created_at" AS "createdAt"`;

// Stores both messages, or neither, in the thread that `target` creates or selects. Its
// parameters are $1 to $3, then `targetValues` from $7.
async function saveTurn(
  target: string,
  userId: string,
  threadId: string,
  question: string,
  reply: Reply,
  ...targetValues: DocumentFilter[]
) {
  const { rows } = await pool.query<Message>(
    `WITH "target" AS (${target})
     INSERT INTO "message" ("thread_id", "user_id", "role", "text", "status", "citations")
     SELECT "target"."id", $1, m."role", m."text", m."status", m."citations"
     FROM "target", (VALUES
       (1, 'user', $3, NULL, '[]'::jsonb),
       (2, 'assistant', $4, $5, $6::jsonb)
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
     VALUES ($2, $1, $3, $7) RETURNING "id"`,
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
