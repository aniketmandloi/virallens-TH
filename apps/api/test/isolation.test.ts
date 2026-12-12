import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeAll, expect, test, vi } from "vitest";
import { deleteFiles, openFile } from "../src/files.ts";
import app from "../src/index.ts";
import { completeChat, embedTexts } from "../src/models.ts";
import { signUp } from "./accounts.ts";
import {
  addDocument,
  ask,
  deleteThread,
  embedWords,
  getThread,
  listThreads,
} from "./questions.ts";
import {
  deleteDocument,
  getDocument,
  listDocuments,
  processVersion,
  requestToken,
} from "./uploads.ts";

vi.mock("../src/files.ts");
vi.mock("../src/models.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/models.ts")>()),
  completeChat: vi.fn(),
  embedTexts: vi.fn(),
}));

const versionId = randomUUID();
let documentId: string;
let owner: string | undefined;
let stranger: string | undefined;

beforeAll(async () => {
  owner = (await signUp()).cookie;
  stranger = (await signUp()).cookie;
  await requestToken(owner, { versionId });
  documentId = (await listDocuments(owner))[0].id;
});

test("another user's documents are not listed", async () => {
  expect(await listDocuments(stranger)).toEqual([]);
});

test("another user's version cannot be processed", async () => {
  expect((await processVersion(stranger, versionId)).status).toBe(404);
  expect(await listDocuments(owner)).toMatchObject([{ status: "processing" }]);
});

test("another user's file cannot be opened", async () => {
  vi.mocked(openFile).mockImplementation(async () =>
    new Blob(["secret"]).stream(),
  );
  const openAs = (cookie = "") =>
    request(app)
      .get(`/api/documents/${documentId}/versions/${versionId}/file`)
      .set("Cookie", cookie);

  expect((await openAs(owner)).status).toBe(200);
  expect((await openAs(stranger)).status).toBe(404);
});

test("another user's document cannot be opened", async () => {
  expect((await getDocument(owner, documentId)).status).toBe(200);
  expect((await getDocument(stranger, documentId)).status).toBe(404);
});

test("another user's document cannot be deleted", async () => {
  expect((await deleteDocument(stranger, documentId)).status).toBe(404);
  expect(deleteFiles).not.toHaveBeenCalled();
  expect(await listDocuments(owner)).toMatchObject([{ id: documentId }]);
});

test("another user's document cannot be given a new version", async () => {
  const response = await requestToken(stranger, { documentId });

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Not found" });
  expect(await listDocuments(owner)).toMatchObject([{ newVersion: null }]);
});

test("another user's version id gets no upload token", async () => {
  const response = await requestToken(stranger, { versionId });

  expect(response.body).not.toHaveProperty("clientToken");
  expect(await listDocuments(stranger)).toEqual([]);
});

test("an id that is not a UUID is not found", async () => {
  expect((await processVersion(owner, "1")).status).toBe(404);
});

test("another user's chunks are never searched, sent to the model or cited", async () => {
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map(embedWords),
  );
  vi.mocked(completeChat).mockResolvedValue("The code is 1234 [1].");
  await addDocument(owner, "secret.md", "The vault code is 1234");
  await addDocument(stranger, "notes.md", "The vault is in the basement");

  const owned = await ask(owner, "vault");
  expect(owned.body.messages[1].citations).toMatchObject([
    { documentName: "secret.md" },
  ]);

  const asked = await ask(stranger, "vault");
  expect(asked.body.messages[1].citations).toMatchObject([
    { documentName: "notes.md" },
  ]);
  expect(vi.mocked(completeChat).mock.lastCall?.[1][1].content).not.toContain(
    "1234",
  );

  const refused = await ask(stranger, "vault code 1234");
  expect(JSON.stringify(refused.body)).not.toContain("secret.md");
});

test("another user's thread cannot be listed, read, extended or deleted", async () => {
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map(embedWords),
  );
  const { body: thread } = await ask(owner, "unrelated");

  const listed = await listThreads(stranger);
  expect(JSON.stringify(listed.body)).not.toContain(thread.id);
  expect((await getThread(stranger, thread.id)).status).toBe(404);
  expect((await deleteThread(stranger, thread.id)).status).toBe(404);
  expect((await ask(stranger, "unrelated", thread.id)).status).toBe(404);
  expect((await getThread(owner, thread.id)).body).toEqual(thread);
});

test("a thread cannot be limited to another user's document", async () => {
  const response = await ask(stranger, "vault", undefined, [documentId]);

  expect(response.status).toBe(404);
});
