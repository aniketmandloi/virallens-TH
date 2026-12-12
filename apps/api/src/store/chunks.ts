import type { PoolClient } from "pg";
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
