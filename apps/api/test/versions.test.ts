import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, expect, test, vi } from "vitest";
import { pool } from "../src/database.ts";
import { deleteFiles, openFile, readFile } from "../src/files.ts";
import app from "../src/index.ts";
import { completeChat, embedTexts } from "../src/models.ts";
import { signUp } from "./accounts.ts";
import { addDocument, ask, embedWords, getThread } from "./questions.ts";
import { listDocuments, processVersion, requestToken } from "./uploads.ts";

vi.mock("../src/files.ts");
vi.mock("../src/models.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/models.ts")>()),
  completeChat: vi.fn(),
  embedTexts: vi.fn(),
}));

const megabyte = 1024 * 1024;

beforeEach(() => {
  vi.mocked(deleteFiles).mockReset().mockResolvedValue();
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map(embedWords),
  );
  vi.mocked(completeChat).mockResolvedValue("See the handbook [1].");
});

async function addHandbook() {
  const { cookie } = await signUp();
  const versionId = await addDocument(cookie, "handbook.md", "Leave is 20");
  const [{ id }] = await listDocuments(cookie);
  return { cookie, versionId, documentId: String(id) };
}

async function askAboutLeave(cookie: string | undefined) {
  const { body } = await ask(cookie, "leave");
  return body.messages[1].citations;
}

function openVersion(
  cookie: string | undefined,
  documentId: string,
  versionId: string,
) {
  vi.mocked(openFile).mockResolvedValueOnce(new Blob(["Leave"]).stream());
  return request(app)
    .get(`/api/documents/${documentId}/versions/${versionId}/file`)
    .set("Cookie", cookie ?? "");
}

test("a new version replaces the old one once it is ready", async () => {
  const { cookie, versionId, documentId } = await addHandbook();
  const { body: thread } = await ask(cookie, "leave");
  expect(thread.messages[1].citations).toMatchObject([
    { version: 1, text: "Leave is 20", replacedBy: null },
  ]);

  const secondId = randomUUID();
  await requestToken(cookie, { versionId: secondId, documentId });
  expect(await listDocuments(cookie)).toMatchObject([
    {
      versionId,
      version: 1,
      status: "ready",
      newVersion: { version: 2, status: "processing", failureReason: null },
    },
  ]);
  expect(await askAboutLeave(cookie)).toMatchObject([{ version: 1 }]);

  vi.mocked(readFile).mockResolvedValueOnce(Buffer.from("Leave is 25"));
  expect((await processVersion(cookie, secondId)).status).toBe(204);

  expect(await listDocuments(cookie)).toMatchObject([
    { versionId: secondId, version: 2, status: "ready", newVersion: null },
  ]);
  expect(deleteFiles).toHaveBeenLastCalledWith([`${versionId}/handbook.md`]);
  const { rowCount } = await pool.query(
    `SELECT 1 FROM "chunk" WHERE "version_id" = $1`,
    [versionId],
  );
  expect(rowCount).toBe(0);
  expect(await askAboutLeave(cookie)).toMatchObject([
    { version: 2, text: "Leave is 25", replacedBy: null },
  ]);
  const saved = await getThread(cookie, thread.id);
  expect(saved.body.messages[1].citations).toMatchObject([
    { version: 1, text: "Leave is 20", replacedBy: 2 },
  ]);
  expect((await openVersion(cookie, documentId, versionId)).status).toBe(404);
  expect((await openVersion(cookie, documentId, secondId)).status).toBe(200);
});

test("a new version that fails leaves the old one current", async () => {
  const { cookie, versionId, documentId } = await addHandbook();

  await addDocument(cookie, "handbook.md", "MZ\0", documentId);

  expect(await listDocuments(cookie)).toMatchObject([
    {
      versionId,
      version: 1,
      status: "ready",
      newVersion: {
        version: 2,
        status: "failed",
        failureReason: "Only PDF, DOCX, TXT and Markdown files are supported.",
      },
    },
  ]);
  expect(await askAboutLeave(cookie)).toMatchObject([
    { version: 1, replacedBy: null },
  ]);
  expect((await openVersion(cookie, documentId, versionId)).status).toBe(200);
});

test("an older version that finishes last does not become current", async () => {
  const { cookie, documentId } = await addHandbook();
  const secondId = randomUUID();
  await requestToken(cookie, { versionId: secondId, documentId });
  let thirdId = "";
  vi.mocked(readFile).mockImplementationOnce(async () => {
    thirdId = await addDocument(
      cookie,
      "handbook.md",
      "Leave is 30",
      documentId,
    );
    return Buffer.from("Leave is 25");
  });

  expect((await processVersion(cookie, secondId)).status).toBe(204);

  expect(await listDocuments(cookie)).toMatchObject([
    { versionId: thirdId, version: 3, status: "ready", newVersion: null },
  ]);
  expect(await askAboutLeave(cookie)).toMatchObject([
    { version: 3, text: "Leave is 30" },
  ]);
});

test("a new version is ready even when the old file cannot be deleted", async () => {
  const { cookie, documentId } = await addHandbook();
  vi.mocked(deleteFiles).mockRejectedValue(new Error("store is down"));

  await addDocument(cookie, "handbook.md", "Leave is 25", documentId);

  expect(await listDocuments(cookie)).toMatchObject([
    { version: 2, status: "ready", newVersion: null },
  ]);
});

test("replaced versions don't count towards the 100 MB", async () => {
  const { cookie } = await signUp();
  let documentId: string | undefined;
  for (let version = 1; version <= 6; version += 1) {
    const versionId = randomUUID();
    const token = await requestToken(cookie, {
      versionId,
      documentId,
      sizeBytes: 19 * megabyte,
    });
    expect(token.status).toBe(200);
    vi.mocked(readFile).mockResolvedValueOnce(Buffer.from("Leave is 25"));
    await processVersion(cookie, versionId);
    documentId = (await listDocuments(cookie))[0].id;
  }

  expect(await listDocuments(cookie)).toMatchObject([{ version: 6 }]);
});
