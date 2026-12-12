import type { Passage } from "../src/store/chunks.ts";

export function makePassage(passage: Partial<Passage> = {}): Passage {
  return {
    chunkId: "chunk",
    documentId: "document",
    versionId: "version",
    version: 1,
    documentName: "handbook.md",
    mimeType: "text/markdown",
    pageIndex: null,
    pageLabel: null,
    heading: null,
    text: "20 days",
    ...passage,
  };
}
