import { randomUUID } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import type { Citation } from "../src/citations.ts";
import { pool } from "../src/database.ts";
import { completeChat, DailyLimitError, embedTexts } from "../src/models.ts";
import { signUp } from "./accounts.ts";
import {
  addDocument,
  ask,
  deleteThread,
  embedWords,
  getThread,
  listThreads,
} from "./questions.ts";

vi.mock("../src/files.ts");
vi.mock("../src/models.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/models.ts")>()),
  completeChat: vi.fn(),
  embedTexts: vi.fn(),
}));

const refusal = "I couldn't find this in your documents.";

beforeEach(() => {
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map(embedWords),
  );
  vi.mocked(completeChat).mockResolvedValue("Leave is 25 days [1].");
});

async function countThreads(title: string) {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM "thread" WHERE "title" = $1`,
    [title],
  );
  return rowCount;
}

test("a partly covered question is answered, cited and saved", async () => {
  const { cookie } = await signUp();
  const versionId = await addDocument(
    cookie,
    "handbook.md",
    "# Leave\nAnnual leave is 25 days",
  );
  const text =
    "Annual leave is 25 days [1]. The documents don't cover the pension.";
  vi.mocked(completeChat).mockResolvedValue(text);

  const response = await ask(cookie, "  annual leave and the pension  ");

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({
    title: "annual leave and the pension",
    messages: [
      { role: "user", text: "annual leave and the pension", status: null },
      {
        role: "assistant",
        text,
        status: "answer",
        citations: [
          {
            marker: 1,
            versionId,
            version: 1,
            documentName: "handbook.md",
            mimeType: "text/markdown",
            pageIndex: null,
            heading: "Leave",
            snippet: "Annual leave is 25 days",
            text: "Annual leave is 25 days",
          },
        ],
      },
    ],
  });
  expect(completeChat).toHaveBeenCalledWith("answer-model", [
    expect.objectContaining({ role: "system" }),
    {
      role: "user",
      content: expect.stringContaining("Annual leave is 25 days"),
    },
  ]);
  const saved = await getThread(cookie, response.body.id);
  expect(saved.body).toEqual(response.body);
});

test("two passages that disagree are both cited", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  await addDocument(cookie, "contract.md", "Annual leave is 20 days");
  const text = "One says 25 days [1], another 20 days [2]. They disagree.";
  vi.mocked(completeChat).mockResolvedValue(text);

  const response = await ask(cookie, "annual leave");

  const [, reply] = response.body.messages;
  expect(reply).toMatchObject({ text, status: "answer" });
  const names = reply.citations.map(
    ({ documentName }: Citation) => documentName,
  );
  expect(names.sort()).toEqual(["contract.md", "handbook.md"]);
});

test("an unrelated question is refused without asking the model", async () => {
  const { cookie } = await signUp();
  await addDocument(
    cookie,
    "handbook.md",
    "# Leave\n25 days\n# Pay\nMonthly\n# Hours\nNine\n# Dress\nCasual",
  );

  const response = await ask(cookie, "volcano eruptions");

  const [, reply] = response.body.messages;
  expect(reply).toMatchObject({ text: refusal, status: "refusal" });
  expect(reply.citations).toHaveLength(3);
  expect(completeChat).not.toHaveBeenCalled();
});

test("a shared word reaches the model even when the passage isn't similar", async () => {
  const { cookie } = await signUp();
  const filler = Array.from({ length: 50 }, (_, index) => `word${index}`);
  await addDocument(cookie, "handbook.md", `Leave ${filler.join(" ")}`);

  const response = await ask(cookie, "leave");

  expect(response.body.messages[1].status).toBe("answer");
});

test("a reply without a valid citation is saved as a refusal", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  vi.mocked(completeChat).mockResolvedValue("Leave is 30 days [9].");

  const response = await ask(cookie, "annual leave");

  expect(response.body.messages[1]).toMatchObject({
    text: refusal,
    status: "refusal",
    citations: [{ text: "Annual leave is 25 days" }],
  });
});

test("only a document's current version is searched", async () => {
  const { cookie } = await signUp();
  const versionId = await addDocument(cookie, "handbook.md", "Leave is 20");
  await pool.query(
    `WITH "replacement" AS (
       INSERT INTO "document_version"
         ("document_id", "user_id", "version", "blob_pathname", "mime_type", "size_bytes")
       SELECT "document_id", "user_id", 2, 'v2', "mime_type", 1
       FROM "document_version" WHERE "id" = $1
       RETURNING "id", "document_id"
     )
     UPDATE "document" d SET "current_version_id" = r."id"
     FROM "replacement" r WHERE d."id" = r."document_id"`,
    [versionId],
  );

  const response = await ask(cookie, "leave");

  expect(response.body.messages[1]).toMatchObject({
    status: "refusal",
    citations: [],
  });
});

test("a question in a saved thread is added after the earlier ones", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  const { body: thread } = await ask(cookie, "annual leave");

  const response = await ask(cookie, "leave days", thread.id);

  expect(response.status).toBe(201);
  expect(response.body).toMatchObject({ id: thread.id, title: "annual leave" });
  const saved = await getThread(cookie, thread.id);
  expect(saved.body.messages).toEqual([
    ...thread.messages,
    ...response.body.messages,
  ]);
});

test("threads are listed newest first, and a deleted one is gone with its messages", async () => {
  const { cookie } = await signUp();
  const { body: older } = await ask(cookie, "older");
  const { body: newer } = await ask(cookie, "newer");
  expect((await listThreads(cookie)).body).toEqual({
    threads: [
      { id: newer.id, title: "newer" },
      { id: older.id, title: "older" },
    ],
  });

  expect((await deleteThread(cookie, newer.id)).status).toBe(204);

  expect((await listThreads(cookie)).body.threads).toEqual([
    { id: older.id, title: "older" },
  ]);
  expect((await getThread(cookie, newer.id)).status).toBe(404);
  expect((await deleteThread(cookie, newer.id)).status).toBe(404);
  const { rowCount } = await pool.query(
    `SELECT 1 FROM "message" WHERE "thread_id" = $1`,
    [newer.id],
  );
  expect(rowCount).toBe(0);
});

test("nothing is saved when the daily AI allowance is used up", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  const { body: thread } = await ask(cookie, "annual leave");
  vi.mocked(completeChat).mockRejectedValue(new DailyLimitError());
  const question = `annual leave is 25 days ${randomUUID()}`;

  const responses = [
    await ask(cookie, question),
    await ask(cookie, question, thread.id),
  ];

  for (const { status, body } of responses) {
    expect(status).toBe(429);
    expect(body).toEqual({
      error:
        "The free AI allowance for today is used up. It resets at 00:00 UTC.",
    });
  }
  expect(await countThreads(question)).toBe(0);
  expect((await getThread(cookie, thread.id)).body).toEqual(thread);
});

test.each([undefined, 1, " ", "a".repeat(2001)])(
  "question %# is not one to answer",
  async (question) => {
    const { cookie } = await signUp();

    expect((await ask(cookie, question)).status).toBe(400);
  },
);
