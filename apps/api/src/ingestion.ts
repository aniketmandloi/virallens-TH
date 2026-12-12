import { chunkSections } from "./chunking.ts";
import { extractDocx } from "./extraction/docx.ts";
import { extractPdf } from "./extraction/pdf.ts";
import {
  UnprocessableFileError,
  unsupportedFileMessage,
  type Extraction,
} from "./extraction/section.ts";
import { extractText } from "./extraction/text.ts";
import { deleteFiles, readFile } from "./files.ts";
import { logger } from "./logging.ts";
import { DailyLimitError, embedTexts } from "./models.ts";
import { writeOverview } from "./overview.ts";
import { markVersionFailed, markVersionReady } from "./store/documents.ts";

export const maxFileBytes = 20 * 1024 * 1024;
export const fileTooLargeMessage = "Files can be at most 20 MB.";

export const unexpectedFailureReason =
  "Something went wrong while processing this file. Upload it again.";

type UploadedVersion = { documentName: string; blobPathname: string };

// Goes by the file's contents, because its name can say anything.
async function extractSections(file: Buffer): Promise<Extraction> {
  const signature = file.subarray(0, 5).toString("latin1");
  if (signature === "%PDF-") return extractPdf(file);
  if (signature.startsWith("PK\x03\x04")) {
    if (!file.includes("word/document.xml")) {
      throw new UnprocessableFileError(unsupportedFileMessage);
    }
    return extractDocx(file);
  }
  return extractText(file);
}

async function storeVersion(
  userId: string,
  versionId: string,
  version: UploadedVersion,
) {
  const startedAt = performance.now();
  const file = await readFile(version.blobPathname);
  if (file.length > maxFileBytes) {
    throw new UnprocessableFileError(fileTooLargeMessage);
  }

  const { sections, pageCount, unsearchablePages } =
    await extractSections(file);
  const chunks = chunkSections(sections);
  const embeddings = await embedTexts(
    chunks.map(({ heading, text }) =>
      [version.documentName, heading ?? "", text].join("\n"),
    ),
  );
  const replacedFiles = await markVersionReady(userId, versionId, {
    pageCount,
    unsearchablePages,
    chunks: chunks.map((chunk, index) => ({
      ...chunk,
      embedding: embeddings[index],
    })),
  });

  if (replacedFiles.length > 0) {
    await deleteFiles(replacedFiles).catch((error: Error) => {
      logger.error(
        { versionId, stack: error.stack },
        "replaced files not deleted",
      );
    });
  }

  const durationMs = Math.round(performance.now() - startedAt);
  logger.info(
    {
      versionId,
      bytes: file.length,
      chunks: chunks.length,
      pages: pageCount,
      pagesPerSecond: pageCount && (pageCount * 1000) / durationMs,
      durationMs,
    },
    "document ingested",
  );
}

// Leaves the version ready or failed, unless it was deleted meanwhile. Throws only what the
// user's file didn't cause.
export async function ingestVersion(
  userId: string,
  versionId: string,
  version: UploadedVersion,
) {
  try {
    await storeVersion(userId, versionId, version);
  } catch (error) {
    const isExplained =
      error instanceof UnprocessableFileError ||
      error instanceof DailyLimitError;
    const wasProcessing = await markVersionFailed(
      userId,
      versionId,
      isExplained ? error.message : unexpectedFailureReason,
    );
    if (wasProcessing && !(error instanceof UnprocessableFileError))
      throw error;
    return;
  }
  await writeOverview(userId, versionId);
}
