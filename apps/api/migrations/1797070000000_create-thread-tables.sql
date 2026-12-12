CREATE TABLE "thread" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  -- The documents the thread searches. Null means all of them.
  "document_filter" uuid[],
  "created_at" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "thread_user_id_idx" ON "thread" ("user_id");

CREATE TABLE "message" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "thread_id" uuid NOT NULL REFERENCES "thread" ("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  -- A question and its reply are stored together, so created_at can't order them.
  "position" bigint NOT NULL GENERATED ALWAYS AS IDENTITY,
  "role" text NOT NULL CHECK ("role" IN ('user', 'assistant')),
  "text" text NOT NULL,
  -- Null for the user's own messages.
  "status" text CHECK ("status" IN ('answer', 'refusal', 'removed')),
  -- The passages shown under the reply, copied so they outlive the version they came from.
  "citations" jsonb NOT NULL DEFAULT '[]',
  "created_at" timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (("role" = 'user') = ("status" IS NULL))
);

CREATE INDEX "message_thread_id_idx" ON "message" ("thread_id", "position");
CREATE INDEX "message_user_id_idx" ON "message" ("user_id");
