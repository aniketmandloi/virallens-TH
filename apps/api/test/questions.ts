import { randomUUID } from "node:crypto";
import request from "supertest";
import { vi } from "vitest";
import { readFile } from "../src/files.ts";
import app from "../src/index.ts";
import { processVersion, requestToken } from "./uploads.ts";

const dimensions = 768;

// Gives each word its own direction, so texts are similar when they share words.
const directions = new Map<string, number>();

export function embedWords(text: string) {
  const embedding = new Array<number>(dimensions).fill(0);
  for (const word of text.toLowerCase().match(/\w+/g) ?? []) {
    if (!directions.has(word)) {
      directions.set(word, directions.size % dimensions);
    }
    embedding[directions.get(word) ?? 0] = 1;
  }
  return embedding;
}

// Needs files.ts and models.ts mocked.
export async function addDocument(
  cookie: string | undefined,
  fileName: string,
  contents: string | Buffer,
  documentId?: string,
) {
  const versionId = randomUUID();
  vi.mocked(readFile).mockResolvedValueOnce(Buffer.from(contents));
  await requestToken(cookie, { versionId, fileName, documentId });
  await processVersion(cookie, versionId);
  return versionId;
}

export function ask(
  cookie: string | undefined,
  question: unknown,
  threadId?: string,
  documentIds?: unknown,
) {
  return request(app)
    .post(threadId ? `/api/threads/${threadId}/messages` : "/api/threads")
    .set("Cookie", cookie ?? "")
    .send({ question, documentIds });
}

export function getThread(cookie: string | undefined, threadId: string) {
  return request(app)
    .get(`/api/threads/${threadId}`)
    .set("Cookie", cookie ?? "");
}

export function listThreads(cookie: string | undefined) {
  return request(app)
    .get("/api/threads")
    .set("Cookie", cookie ?? "");
}

export function deleteThread(cookie: string | undefined, threadId: string) {
  return request(app)
    .delete(`/api/threads/${threadId}`)
    .set("Cookie", cookie ?? "");
}
