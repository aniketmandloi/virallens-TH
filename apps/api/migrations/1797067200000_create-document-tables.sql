CREATE TABLE "document" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  -- Null until the first version is ready.
  "current_version_id" uuid,
  "created_at" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "document_user_id_idx" ON "document" ("user_id");

CREATE TABLE "document_version" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "document_id" uuid NOT NULL REFERENCES "document" ("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "version" integer NOT NULL,
  "blob_pathname" text NOT NULL,
  "mime_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "page_count" integer,
  "status" text NOT NULL DEFAULT 'processing' CHECK ("status" IN ('processing', 'ready', 'failed')),
  "failure_reason" text,
  "unsearchable_pages" integer[] NOT NULL DEFAULT '{}',
  "overview" text,
  "overview_citations" jsonb,
  "suggested_questions" text[],
  "created_at" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("document_id", "version")
);

CREATE INDEX "document_version_user_id_idx" ON "document_version" ("user_id");

ALTER TABLE "document"
  ADD FOREIGN KEY ("current_version_id") REFERENCES "document_version" ("id") ON DELETE SET NULL;

CREATE TABLE "chunk" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "document_id" uuid NOT NULL REFERENCES "document" ("id") ON DELETE CASCADE,
  "version_id" uuid NOT NULL REFERENCES "document_version" ("id") ON DELETE CASCADE,
  -- The order of the version's chunks, from 0.
  "position" integer NOT NULL,
  "page_index" integer,
  "page_label" text,
  "heading" text,
  "text" text NOT NULL,
  "tsv" tsvector NOT NULL GENERATED ALWAYS AS (
    to_tsvector('english', coalesce("heading", '') || ' ' || "text")
  ) STORED,
  "embedding" vector(768) NOT NULL,
  UNIQUE ("version_id", "position")
);

CREATE INDEX "chunk_user_id_idx" ON "chunk" ("user_id");
CREATE INDEX "chunk_document_id_idx" ON "chunk" ("document_id");
CREATE INDEX "chunk_tsv_idx" ON "chunk" USING gin ("tsv");
CREATE INDEX "chunk_embedding_idx" ON "chunk" USING hnsw ("embedding" vector_cosine_ops);
