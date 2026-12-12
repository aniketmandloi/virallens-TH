import { extname } from "node:path";
import { handleUpload } from "@vercel/blob/client";
import { Router } from "express";
import { unsupportedFileMessage } from "../extraction/section.ts";
import { fileTooLargeMessage, maxFileBytes } from "../ingestion.ts";
import { createDocument, getStoredBytes } from "../store/documents.ts";
import { isUuid } from "./uuid.ts";

const maxStoredBytes = 100 * 1024 * 1024;

const mimeTypes: Partial<Record<string, string>> = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
};

// Its message is shown to the user.
class UploadRejectedError extends Error {}

function parseUpload(pathname: string, clientPayload: string | null) {
  const { versionId, fileName, sizeBytes } = JSON.parse(clientPayload ?? "{}");
  if (
    !isUuid(versionId) ||
    typeof fileName !== "string" ||
    fileName.includes("/") ||
    pathname !== `${versionId}/${fileName}` ||
    !Number.isSafeInteger(sizeBytes)
  ) {
    throw new UploadRejectedError("This upload request is not valid.");
  }
  return { versionId, name: fileName, sizeBytes: Number(sizeBytes) };
}

async function startUpload(
  userId: string,
  pathname: string,
  clientPayload: string | null,
) {
  const upload = parseUpload(pathname, clientPayload);
  const mimeType = mimeTypes[extname(upload.name).toLowerCase()];
  if (!mimeType) throw new UploadRejectedError(unsupportedFileMessage);
  if (upload.sizeBytes < 1) {
    throw new UploadRejectedError("This file is empty.");
  }
  if (upload.sizeBytes > maxFileBytes) {
    throw new UploadRejectedError(fileTooLargeMessage);
  }
  const storedBytes = await getStoredBytes(userId);
  if (storedBytes + upload.sizeBytes > maxStoredBytes) {
    const storedMegabytes = (storedBytes / 1024 / 1024).toFixed(1);
    throw new UploadRejectedError(
      `This file would take you past the 100 MB limit. You are using ${storedMegabytes} MB.`,
    );
  }

  await createDocument(userId, { ...upload, blobPathname: pathname, mimeType });
  // The declared size was checked against both limits, so the file may not be larger.
  return { maximumSizeInBytes: upload.sizeBytes };
}

export const uploads = Router();

uploads.post("/token", async (req, res) => {
  try {
    const token = await handleUpload({
      request: req,
      body: req.body,
      onBeforeGenerateToken: (pathname, clientPayload) =>
        startUpload(res.locals.userId, pathname, clientPayload),
    });
    res.json(token);
  } catch (error) {
    if (!(error instanceof UploadRejectedError)) throw error;
    res.status(400).json({ error: error.message });
  }
});
