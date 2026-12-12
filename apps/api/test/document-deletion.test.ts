import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeEach, expect, test, vi } from "vitest";
import { pool } from "../src/database.ts";
import { deleteFiles, readFile } from "../src/files.ts";
import app from "../src/index.ts";
import { completeChat, embedTexts } from "../src/models.ts";
import { signUp } from "./accounts.ts";
import { addDocument, ask, embedWords, getThread } from "./questions.ts";
import {
  deleteDocument,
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

beforeEach(() => {
  vi.mocked(deleteFiles).mockReset();
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map(embedWords),
  );
  vi.mocked(completeChat).mockResolvedValue("It is 25 days [1].");
});

async function findDocument(cookie: string | undefined, name: string) {
  const documents: { name: string; id: string; citingReplies: number }[] =
    await listDocuments(cookie);
  const document = documents.find((document) => document.name === name);
  if (!document) throw new Error(`${name} is not listed`);
  return document;
}

async function addTwoCitedDocuments() {
  const { cookie } = await signUp();
  const versionId = await addDocument(cookie, "leave.md", "Annual leave 25");
  await addDocument(cookie, "pay.md", "Salaries arrive monthly");
  const { body: leaveThread } = await ask(cookie, "annual leave");
  const { body: payThread } = await ask(cookie, "salaries monthly");
  return { cookie, versionId, leaveThread, payThread };
}

test("deleting a document deletes its file, its chunks and the answers citing it", async () => {
  const { cookie, versionId, leaveThread, payThread } =
    await addTwoCitedDocuments();
  const { id, citingReplies } = await findDocument(cookie, "leave.md");
  expect(citingReplies).toBe(1);

  expect((await deleteDocument(cookie, id)).status).toBe(204);

  expect(deleteFiles).toHaveBeenCalledExactlyOnceWith([
    `${versionId}/leave.md`,
  ]);
  expect(await listDocuments(cookie)).toMatchObject([{ name: "pay.md" }]);
  const file = await request(app)
    .get(`/api/documents/${id}/versions/${versionId}/file`)
    .set("Cookie", cookie ?? "");
  expect(file.status).toBe(404);
  const { rowCount } = await pool.query(
    `SELECT 1 FROM "chunk" WHERE "version_id" = $1`,
    [versionId],
  );
  expect(rowCount).toBe(0);

  const [question, reply] = leaveThread.messages;
  expect((await getThread(cookie, leaveThread.id)).body.messages).toEqual([
    question,
    { ...reply, status: "removed", text: "", citations: [] },
  ]);
  expect((await getThread(cookie, payThread.id)).body).toEqual(payThread);

  const again = await ask(cookie, "annual leave");
  expect(again.body.messages[1].status).toBe("refusal");
});

test("a refusal that showed a deleted document's passages is removed too", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "leave.md", "Annual leave 25");
  const { body: thread } = await ask(cookie, "volcano");
  expect(thread.messages[1]).toMatchObject({
    status: "refusal",
    citations: [{ documentName: "leave.md" }],
  });
  const { id, citingReplies } = await findDocument(cookie, "leave.md");
  expect(citingReplies).toBe(1);

  await deleteDocument(cookie, id);

  const saved = await getThread(cookie, thread.id);
  expect(saved.body.messages[1]).toMatchObject({
    status: "removed",
    text: "",
    citations: [],
  });
});

test("nothing changes when the file cannot be deleted", async () => {
  const { cookie, leaveThread } = await addTwoCitedDocuments();
  const documents = await listDocuments(cookie);
  const { id } = await findDocument(cookie, "leave.md");
  vi.mocked(deleteFiles).mockRejectedValue(new Error("store is down"));

  expect((await deleteDocument(cookie, id)).status).toBe(500);

  expect(await listDocuments(cookie)).toEqual(documents);
  expect((await getThread(cookie, leaveThread.id)).body).toEqual(leaveThread);
});

test("a reply written while its document is deleted keeps none of it", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "leave.md", "Annual leave 25");
  const { id } = await findDocument(cookie, "leave.md");
  vi.mocked(completeChat).mockImplementation(async () => {
    await deleteDocument(cookie, id);
    return "It is 25 days [1].";
  });

  const response = await ask(cookie, "annual leave");

  expect(response.body.messages[1]).toMatchObject({
    status: "removed",
    text: "",
    citations: [],
  });
});

test.each([
  ["succeeds", async () => Buffer.from("Annual leave 25")],
  ["finds no file", () => Promise.reject(new Error("no file"))],
])(
  "processing that %s after a delete brings nothing back",
  async (_case, read) => {
    const { cookie } = await signUp();
    const versionId = randomUUID();
    await requestToken(cookie, { versionId });
    const [{ id }] = await listDocuments(cookie);
    vi.mocked(readFile).mockImplementationOnce(async () => {
      await deleteDocument(cookie, id);
      return read();
    });

    expect((await processVersion(cookie, versionId)).status).toBe(204);

    expect(await listDocuments(cookie)).toEqual([]);
  },
);
