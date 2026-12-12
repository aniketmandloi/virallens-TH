import { pipeline } from "node:stream/promises";
import { Router } from "express";
import { openFile } from "../files.ts";
import { ingestVersion } from "../ingestion.ts";
import {
  findFile,
  findProcessingVersion,
  listDocuments,
} from "../store/documents.ts";
import { requireUuid } from "./uuid.ts";

export const documents = Router();

documents.param("id", requireUuid);
documents.param("versionId", requireUuid);

documents.get("/", async (_req, res) => {
  res.json({ documents: await listDocuments(res.locals.userId) });
});

// Answers 204 once processing has ended. The document list says whether it worked.
documents.post("/:versionId/process", async (req, res) => {
  const { userId } = res.locals;
  const { versionId } = req.params;
  const version = await findProcessingVersion(userId, versionId);
  if (!version) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await ingestVersion(userId, versionId, version);
  res.status(204).end();
});

documents.get("/:id/versions/:versionId/file", async (req, res) => {
  const { id, versionId } = req.params;
  const version = await findFile(res.locals.userId, id, versionId);
  const file = version && (await openFile(version.blobPathname));
  if (!file) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.set({
    "Content-Type": version.mimeType,
    "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(version.name)}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  await pipeline(file, res);
});
