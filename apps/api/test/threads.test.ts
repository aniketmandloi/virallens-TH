import { randomUUID } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import type { Citation } from "../src/citations.ts";
import { pool } from "../src/database.ts";
import { completeChat, DailyLimitError, embedTexts } from "../src/models.ts";
import { signUp } from "./accounts.ts";
import { readFixture } from "./fixtures.ts";
import {
  addDocument,
  ask,
  deleteThread,
  embedWords,
  getThread,
  listThreads,
} from "./questions.ts";
import { listDocuments } from "./uploads.ts";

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

test("a PDF answer can use table rows and column headings from different chunks of the cited page", async () => {
  const { cookie } = await signUp();
  await addDocument(
    cookie,
    "tax-returns.pdf",
    await readFixture("irs-tables.pdf"),
  );
  const row =
    "Student loan interest deduction | 12,719 | 14,145 | 10,104 | 7,753 | -20.6 | -45.2";
  const columnYears = "\n2019 | 2020\n";
  vi.mocked(completeChat).mockImplementation(async (_model, messages) => {
    const passages = messages.at(-1)?.content.split("</passage>") ?? [];
    const index = passages.findIndex(
      (passage) =>
        passage.includes(row) &&
        passage.includes(columnYears) &&
        passage.includes("money amounts are in millions of dollars"),
    );
    if (index === -1) return "NOT_FOUND";
    return `The student loan interest deduction was $7,753 million [${index + 1}].`;
  });

  const response = await ask(
    cookie,
    "What was the student loan interest deduction in 2020?",
  );

  expect(response.status).toBe(201);
  expect(response.body.messages[1]).toMatchObject({
    status: "answer",
    text: "The student loan interest deduction was $7,753 million [1].",
    citations: [
      {
        documentName: "tax-returns.pdf",
        mimeType: "application/pdf",
        pageIndex: 1,
        pageLabel: "22",
        text: expect.stringContaining(columnYears),
      },
    ],
  });
  expect(response.body.messages[1].citations[0].text).toContain(row);
});

test("a DOCX file's passage is cited under its heading, whatever the file is called", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.txt", await readFixture("handbook.docx"));

  const response = await ask(cookie, "annual leave entitlement");

  expect(response.body.messages[1]).toMatchObject({
    status: "answer",
    citations: [
      {
        pageIndex: null,
        heading: "Entitlement",
        text: expect.stringContaining("Annual leave | 25"),
      },
    ],
  });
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

// The rewrite model gives each of these replies in turn. The answer model always cites [1].
function stubRewrites(...replies: string[]) {
  vi.mocked(completeChat).mockImplementation(async (model) =>
    model === "rewrite-model" ? (replies.shift() ?? "") : "It is 25 days [1].",
  );
}

function lastPrompt(model: string) {
  const prompts = vi
    .mocked(completeChat)
    .mock.calls.filter(([calledModel]) => calledModel === model);
  return prompts.at(-1)?.[1].at(-1)?.content;
}

test("a follow-up is searched and answered as a standalone question, and kept in the user's words", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  stubRewrites('"annual leave days before"');
  const { body: thread } = await ask(cookie, "annual leave");

  const response = await ask(cookie, "and before?", thread.id);

  expect(lastPrompt("rewrite-model")).toBe(
    "Conversation:\nUser: annual leave\nAssistant: It is 25 days.\n\nLast question: and before?",
  );
  expect(embedTexts).toHaveBeenLastCalledWith(["annual leave days before"]);
  expect(lastPrompt("answer-model")).toContain(
    "Question: annual leave days before",
  );
  expect(response.body.messages).toMatchObject([
    { text: "and before?" },
    { status: "answer" },
  ]);
});

test.each(["", " ", "a".repeat(2001)])(
  "unusable rewrite %# falls back to the user's question",
  async (rewrite) => {
    const { cookie } = await signUp();
    await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
    stubRewrites(rewrite);
    const { body: thread } = await ask(cookie, "annual leave");

    await ask(cookie, "leave days", thread.id);

    expect(embedTexts).toHaveBeenLastCalledWith(["leave days"]);
  },
);

test("a follow-up is rewritten from the last 3 turns without removed replies", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  stubRewrites();
  const { body: thread } = await ask(cookie, "annual leave one");
  await ask(cookie, "annual leave two", thread.id);
  const { body: removedTurn } = await ask(
    cookie,
    "annual leave three",
    thread.id,
  );
  await ask(cookie, "annual leave four", thread.id);
  await pool.query(
    `UPDATE "message" SET "status" = 'removed', "text" = '' WHERE "id" = $1`,
    [removedTurn.messages[1].id],
  );

  await ask(cookie, "annual leave five", thread.id);

  expect(lastPrompt("rewrite-model")).toBe(
    [
      "Conversation:",
      "User: annual leave two",
      "Assistant: It is 25 days.",
      "User: annual leave three",
      "User: annual leave four",
      "Assistant: It is 25 days.",
      "",
      "Last question: annual leave five",
    ].join("\n"),
  );
});

test("a filtered thread only ever cites the chosen documents", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  const [chosen] = await listDocuments(cookie);
  await addDocument(cookie, "contract.md", "Annual leave days");
  stubRewrites("annual leave days");

  const { body: thread } = await ask(cookie, "annual leave days", undefined, [
    chosen.id,
  ]);
  const { body: followUp } = await ask(cookie, "and now?", thread.id);

  expect((await getThread(cookie, thread.id)).body.documentFilter).toEqual([
    chosen.id,
  ]);
  for (const { messages } of [thread, followUp]) {
    expect(messages[1].status).toBe("answer");
    expect(messages[1].citations).toMatchObject([{ documentId: chosen.id }]);
  }
  expect(lastPrompt("answer-model")).not.toContain("contract.md");
});

test("a thread whose chosen document was deleted refuses instead of searching the others", async () => {
  const { cookie } = await signUp();
  await addDocument(cookie, "handbook.md", "Annual leave is 25 days");
  const [chosen] = await listDocuments(cookie);
  await addDocument(cookie, "contract.md", "Annual leave days");
  stubRewrites();
  const { body: thread } = await ask(cookie, "annual leave days", undefined, [
    chosen.id,
  ]);
  await pool.query(`DELETE FROM "document" WHERE "id" = $1`, [chosen.id]);

  const response = await ask(cookie, "annual leave days", thread.id);

  expect(response.body.messages[1]).toMatchObject({
    status: "refusal",
    citations: [],
  });
});

test.each([
  [[], 400],
  ["all", 400],
  [["1"], 404],
  [[randomUUID()], 404],
])("%j is not a choice of documents", async (documentIds, status) => {
  const { cookie } = await signUp();

  const response = await ask(cookie, "leave", undefined, documentIds);

  expect(response.status).toBe(status);
  expect((await listThreads(cookie)).body.threads).toEqual([]);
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
