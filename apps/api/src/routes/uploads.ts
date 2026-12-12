import { extname } from "node:path";
import { handleUpload } from "@vercel/blob/client";
import { Router } from "express";
import { unsupportedFileMessage } from "../extraction/section.ts";
import { fileTooLargeMessage, maxFileBytes } from "../ingestion.ts";
import {
  addVersion,
  createDocument,
  getStoredBytes,
} from "../store/documents.ts";
import { isUuid } from "./uuid.ts";

const maxStoredBytes = 100 * 1024 * 1024;

const mimeTypes: Partial<Record<string, string>> = {
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
};

// Its message is shown to the user.
class UploadRejectedError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function parseUpload(
  pathname: string,
  clientPayload: string | null,
): {
  documentId?: string;
  file: { versionId: string; name: string; sizeBytes: number };
} {
  const { versionId, documentId, fileName, sizeBytes } = JSON.parse(
    clientPayload ?? "{}",
  );
  if (
    !isUuid(versionId) ||
    (documentId !== undefined && !isUuid(documentId)) ||
    typeof fileName !== "string" ||
    fileName.includes("/") ||
    pathname !== `${versionId}/${fileName}` ||
    !Number.isSafeInteger(sizeBytes)
  ) {
    throw new UploadRejectedError("This upload request is not valid.");
  }
  return {
    documentId,
    file: { versionId, name: fileName, sizeBytes },
  };
}

async function startUpload(
  userId: string,
  pathname: string,
  clientPayload: string | null,
) {
  const { documentId, file } = parseUpload(pathname, clientPayload);
  const mimeType = mimeTypes[extname(file.name).toLowerCase()];
  if (!mimeType) throw new UploadRejectedError(unsupportedFileMessage);
  if (file.sizeBytes < 1) {
    throw new UploadRejectedError("This file is empty.");
  }
  if (file.sizeBytes > maxFileBytes) {
    throw new UploadRejectedError(fileTooLargeMessage);
  }
  const storedBytes = await getStoredBytes(userId);
  if (storedBytes + file.sizeBytes > maxStoredBytes) {
    const storedMegabytes = (storedBytes / 1024 / 1024).toFixed(1);
    throw new UploadRejectedError(
      `This file would take you past the 100 MB limit. You are using ${storedMegabytes} MB.`,
    );
  }

  const uploadedFile = { ...file, blobPathname: pathname, mimeType };
  if (documentId === undefined) {
    await createDocument(userId, uploadedFile);
  } else if (!(await addVersion(userId, documentId, uploadedFile))) {
    throw new UploadRejectedError("Not found", 404);
  }
  // The declared size was checked against both limits, so the file may not be larger.
  return { maximumSizeInBytes: file.sizeBytes };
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
    res.status(error.status).json({ error: error.message });
  }
});
