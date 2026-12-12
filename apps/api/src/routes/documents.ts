import { pipeline } from "node:stream/promises";
import { Router } from "express";
import { deleteFiles, openFile } from "../files.ts";
import { ingestVersion, unexpectedFailureReason } from "../ingestion.ts";
import { overviewFailureReason, writeOverview } from "../overview.ts";
import {
  deleteDocument,
  findDocument,
  findFile,
  findProcessingVersion,
  listDocumentBlobPathnames,
  listDocuments,
  markStalledVersionsFailed,
} from "../store/documents.ts";
import { requireUuid } from "./uuid.ts";

export const documents = Router();

documents.param("id", requireUuid);
documents.param("versionId", requireUuid);

documents.get("/", async (_req, res) => {
  const { userId } = res.locals;
  await markStalledVersionsFailed(userId, unexpectedFailureReason);
  res.json({ documents: await listDocuments(userId) });
});

documents.get("/:id", async (req, res) => {
  const document = await findDocument(
    res.locals.userId,
    req.params.id,
    overviewFailureReason,
  );
  if (!document) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json(document);
});

documents.delete("/:id", async (req, res) => {
  const { userId } = res.locals;
  const { id } = req.params;
  const blobPathnames = await listDocumentBlobPathnames(userId, id);
  if (blobPathnames.length === 0) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  // The files go first: once the rows are gone, nothing says which files are left.
  await deleteFiles(blobPathnames);
  await deleteDocument(userId, id);
  res.status(204).end();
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

// Answers 204 once writing has ended. The document says whether it worked.
documents.post("/:versionId/overview", async (req, res) => {
  const { userId } = res.locals;
  if (!(await writeOverview(userId, req.params.versionId))) {
    res.status(404).json({ error: "Not found" });
    return;
  }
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
