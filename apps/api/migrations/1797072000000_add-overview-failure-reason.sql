-- Set when the overview could not be written. While it and "overview" are both null, a ready
-- version's overview is still being written.
ALTER TABLE "document_version" ADD COLUMN "overview_failure_reason" text;
