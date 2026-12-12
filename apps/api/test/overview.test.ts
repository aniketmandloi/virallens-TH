import { beforeEach, expect, test, vi } from "vitest";
import { pool } from "../src/database.ts";
import { completeChat, DailyLimitError, embedTexts } from "../src/models.ts";
import { parseOverview } from "../src/overview.ts";
import { signUp } from "./accounts.ts";
import { makePassage } from "./passages.ts";
import { addDocument, embedWords } from "./questions.ts";
import { getDocument, listDocuments, retryOverview } from "./uploads.ts";

vi.unmock("../src/overview.ts");
vi.mock("../src/files.ts");
vi.mock("../src/models.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/models.ts")>()),
  completeChat: vi.fn(),
  embedTexts: vi.fn(),
}));

const questions = ["How long is leave?", "When is pay?", "Who may apply?"];
const overviewText =
  "This is a staff handbook [1]. It explains annual leave [1]. Leave is 25 days [2].";
const goodReply = `OVERVIEW:
${overviewText}
QUESTIONS:
${questions.join("\n")}`;

const dailyLimit =
  "The free AI allowance for today is used up. It resets at 00:00 UTC.";

beforeEach(() => {
  vi.mocked(completeChat).mockReset().mockResolvedValue(goodReply);
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map(embedWords),
  );
});

async function addHandbook() {
  const { cookie } = await signUp();
  const versionId = await addDocument(
    cookie,
    "handbook.md",
    "# About\nA staff handbook\n# Leave\nLeave is 25 days",
  );
  const [{ id }] = await listDocuments(cookie);
  return { cookie, versionId, documentId: String(id) };
}

test.each([
  ["the asked format", goodReply],
  [
    "Markdown around the labels and questions",
    `**Overview:**\n\n${overviewText}\n\n## Questions\n\n1. ${questions[0]} [1]\n2) ${questions[1]}\n- ${questions[2]}\n`,
  ],
])("an overview in %s is read", (_case, reply) => {
  const passages = [
    makePassage({ chunkId: "about" }),
    makePassage({ chunkId: "leave" }),
  ];

  expect(parseOverview(reply, passages)).toMatchObject({
    text: overviewText,
    citations: [
      { marker: 1, chunkId: "about" },
      { marker: 2, chunkId: "leave" },
    ],
    questions,
  });
});

test("a fifth sentence with its citation after the period is accepted", () => {
  const reply = goodReply.replace(
    overviewText,
    overviewText +
      " Leave is paid [2]. The handbook covers staff policies. [1]",
  );

  expect(
    parseOverview(reply, [
      makePassage({ chunkId: "about" }),
      makePassage({ chunkId: "leave" }),
    ]),
  ).toMatchObject({ questions });
});

test("a ready document has an overview with checked citations and three questions", async () => {
  const { cookie, versionId, documentId } = await addHandbook();

  const { status, body } = await getDocument(cookie, documentId);

  expect(status).toBe(200);
  expect(body).toMatchObject({
    versionId,
    status: "ready",
    overview: overviewText,
    overviewCitations: [
      { marker: 1, text: "A staff handbook" },
      { marker: 2, text: "Leave is 25 days" },
    ],
    suggestedQuestions: questions,
    overviewFailureReason: null,
  });
});

test("a document is ready while its overview is still being written", async () => {
  const { cookie } = await signUp();
  let whileWriting: unknown;
  vi.mocked(completeChat).mockImplementation(async () => {
    const [{ id }] = await listDocuments(cookie);
    whileWriting = (await getDocument(cookie, id)).body;
    return goodReply;
  });

  await addDocument(cookie, "handbook.md", "A handbook\n# Leave\n25 days");

  expect(whileWriting).toMatchObject({
    status: "ready",
    overview: null,
    overviewFailureReason: null,
  });
});

test.each([
  ["cites a passage that isn't there", goodReply.replace("[2]", "[9]")],
  ["cites nothing", goodReply.replace(/\[\d\]/g, "")],
  [
    "has fewer than three sentences",
    goodReply.replace(" It explains annual leave [1].", ""),
  ],
  [
    "has more than five sentences",
    goodReply.replace(
      overviewText,
      overviewText +
        " It covers time off [2]. Leave is paid [2]. Staff can take holidays [2].",
    ),
  ],
  ["has only two questions", goodReply.replace(questions[2], "")],
  ["has no questions", "This is a staff handbook [1]."],
])("an overview that %s is never shown", async (_case, reply) => {
  vi.mocked(completeChat).mockResolvedValue(reply);

  const { cookie, documentId } = await addHandbook();

  expect((await getDocument(cookie, documentId)).body).toMatchObject({
    status: "ready",
    overview: null,
    overviewCitations: null,
    suggestedQuestions: null,
    overviewFailureReason: "The overview could not be written.",
  });
});

test("a used-up allowance leaves the document ready, and the overview can be retried", async () => {
  vi.mocked(completeChat).mockRejectedValue(new DailyLimitError());
  const { cookie, versionId, documentId } = await addHandbook();
  expect((await getDocument(cookie, documentId)).body).toMatchObject({
    status: "ready",
    overview: null,
    suggestedQuestions: null,
    overviewFailureReason: dailyLimit,
  });
  vi.mocked(completeChat).mockResolvedValue(goodReply);

  expect((await retryOverview(cookie, versionId)).status).toBe(204);

  expect((await getDocument(cookie, documentId)).body).toMatchObject({
    suggestedQuestions: questions,
    overviewFailureReason: null,
  });
});

test("only the owner can have a missing overview written, and only once", async () => {
  const { cookie, versionId } = await addHandbook();
  const stranger = await signUp();
  vi.mocked(completeChat).mockClear();

  expect((await retryOverview(cookie, versionId)).status).toBe(404);
  await pool.query(
    `UPDATE "document_version" SET "overview" = NULL WHERE "id" = $1`,
    [versionId],
  );
  expect((await retryOverview(stranger.cookie, versionId)).status).toBe(404);

  expect(completeChat).not.toHaveBeenCalled();
});

test("an overview that was never finished is reported as not written", async () => {
  const { cookie, versionId, documentId } = await addHandbook();
  await pool.query(
    `UPDATE "document_version"
     SET "overview" = NULL, "created_at" = now() - interval '16 minutes'
     WHERE "id" = $1`,
    [versionId],
  );

  expect((await getDocument(cookie, documentId)).body).toMatchObject({
    overviewFailureReason: "The overview could not be written.",
  });
});

test("a long document's overview is written from 10 passages, first and last included", async () => {
  const { cookie } = await signUp();
  const sections = Array.from(
    { length: 35 },
    (_, index) => `# Part ${index}\nsection-${index}-text`,
  );

  await addDocument(cookie, "long.md", sections.join("\n"));

  expect(completeChat).toHaveBeenCalledOnce();
  const prompt = vi.mocked(completeChat).mock.lastCall?.[1][1].content ?? "";
  const sent = [...prompt.matchAll(/section-(\d+)-text/g)].map(([, part]) =>
    Number(part),
  );
  expect(sent).toHaveLength(10);
  expect(sent[0]).toBe(0);
  expect(sent[5]).toBeGreaterThan(15);
  expect(sent[5]).toBeLessThan(22);
  expect(sent[9]).toBe(34);
});
