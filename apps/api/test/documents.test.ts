import { randomUUID } from "node:crypto";
import { getPayloadFromClientToken } from "@vercel/blob/client";
import request from "supertest";
import { beforeEach, expect, test, vi } from "vitest";
import { pool } from "../src/database.ts";
import { openFile, readFile } from "../src/files.ts";
import app from "../src/index.ts";
import { DailyLimitError, embedTexts } from "../src/models.ts";
import { signUp } from "./accounts.ts";
import { readFixture } from "./fixtures.ts";
import { listDocuments, processVersion, requestToken } from "./uploads.ts";

vi.mock("../src/files.ts");
vi.mock("../src/models.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/models.ts")>()),
  embedTexts: vi.fn(),
}));

const megabyte = 1024 * 1024;

beforeEach(() => {
  vi.mocked(readFile).mockResolvedValue(
    Buffer.from("# Leave\n20 days\n# Pay\nMonthly"),
  );
  vi.mocked(embedTexts).mockImplementation(async (texts) =>
    texts.map(() => Array.from({ length: 768 }, () => 1)),
  );
});

async function countChunks(versionId: string) {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM "chunk" WHERE "version_id" = $1`,
    [versionId],
  );
  return rowCount;
}

test("an uploaded file is Processing, then Ready with its chunks embedded", async () => {
  const { cookie } = await signUp();
  const versionId = randomUUID();

  const token = await requestToken(cookie, { versionId, sizeBytes: 34 });
  expect(token.status).toBe(200);
  expect(getPayloadFromClientToken(token.body.clientToken)).toMatchObject({
    pathname: `${versionId}/handbook.md`,
    maximumSizeInBytes: 34,
  });
  expect(await listDocuments(cookie)).toMatchObject([
    { name: "handbook.md", versionId, status: "processing" },
  ]);

  expect((await processVersion(cookie, versionId)).status).toBe(204);

  const [document] = await listDocuments(cookie);
  expect(document).toMatchObject({ versionId, status: "ready" });
  expect(embedTexts).toHaveBeenLastCalledWith([
    "handbook.md\nLeave\n20 days",
    "handbook.md\nPay\nMonthly",
  ]);
  const { rows } = await pool.query(
    `SELECT c."position", c."heading", c."text"
     FROM "chunk" c JOIN "document" d ON d."current_version_id" = c."version_id"
     WHERE d."id" = $1 ORDER BY c."position"`,
    [document.id],
  );
  expect(rows).toEqual([
    { position: 0, heading: "Leave", text: "20 days" },
    { position: 1, heading: "Pay", text: "Monthly" },
  ]);
  expect((await processVersion(cookie, versionId)).status).toBe(404);
});

test("processing a version twice at once stores its chunks once", async () => {
  const { cookie } = await signUp();
  const versionId = randomUUID();
  await requestToken(cookie, { versionId });

  await Promise.all([
    processVersion(cookie, versionId),
    processVersion(cookie, versionId),
  ]);

  expect(await countChunks(versionId)).toBe(2);
});

test("a partly scanned PDF is Ready and lists the pages it can't search", async () => {
  const { cookie } = await signUp();
  const versionId = randomUUID();
  vi.mocked(readFile).mockResolvedValue(
    await readFixture("partly-scanned.pdf"),
  );
  await requestToken(cookie, { versionId, fileName: "warranty.pdf" });

  await processVersion(cookie, versionId);

  expect(await listDocuments(cookie)).toMatchObject([
    { status: "ready", pageCount: 4, unsearchablePages: [2, 4] },
  ]);
});

test("a version whose processing died is Failed once it can no longer finish", async () => {
  const { cookie } = await signUp();
  const stalledId = randomUUID();
  const recentId = randomUUID();
  await requestToken(cookie, { versionId: stalledId });
  await requestToken(cookie, { versionId: recentId });
  await pool.query(
    `UPDATE "document_version" SET "created_at" = now() - interval '16 minutes'
     WHERE "id" = $1`,
    [stalledId],
  );

  expect(await listDocuments(cookie)).toMatchObject([
    { versionId: recentId, status: "processing" },
    {
      versionId: stalledId,
      status: "failed",
      failureReason:
        "Something went wrong while processing this file. Upload it again.",
    },
  ]);
});

test.each([
  ["setup.exe", 100, "Only PDF, DOCX, TXT and Markdown files are supported."],
  ["large.md", 20 * megabyte + 1, "Files can be at most 20 MB."],
  ["empty.md", 0, "This file is empty."],
])(
  "%s is refused before it is uploaded",
  async (fileName, sizeBytes, error) => {
    const { cookie } = await signUp();

    const response = await requestToken(cookie, { fileName, sizeBytes });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
    expect(await listDocuments(cookie)).toEqual([]);
  },
);

test("an upload past 100 MB in total is refused with the current usage", async () => {
  const { cookie } = await signUp();
  for (let upload = 0; upload < 5; upload += 1) {
    await requestToken(cookie, { sizeBytes: 19.5 * megabyte });
  }

  const response = await requestToken(cookie, { sizeBytes: 3 * megabyte });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error:
      "This file would take you past the 100 MB limit. You are using 97.5 MB.",
  });
});

test("a pathname outside the version's own folder is refused", async () => {
  const { cookie } = await signUp();

  const response = await requestToken(cookie, {
    fileName: `../${randomUUID()}/handbook.md`,
  });

  expect(response.status).toBe(400);
});

test.each([
  [
    "a renamed program",
    () => vi.mocked(readFile).mockResolvedValue(Buffer.from("MZ\0\0")),
    204,
    "Only PDF, DOCX, TXT and Markdown files are supported.",
  ],
  [
    "a spreadsheet",
    () =>
      vi
        .mocked(readFile)
        .mockResolvedValue(Buffer.from("PK\x03\x04\0\0xl/workbook.xml")),
    204,
    "Only PDF, DOCX, TXT and Markdown files are supported.",
  ],
  [
    "a ZIP with a word folder but no Word document",
    async () =>
      vi.mocked(readFile).mockResolvedValue(await readFixture("notes.zip")),
    204,
    "Only PDF, DOCX, TXT and Markdown files are supported.",
  ],
  [
    "a scanned PDF",
    () =>
      vi
        .mocked(readFile)
        .mockImplementation(() => readFixture("all-scanned.pdf")),
    204,
    "This PDF is scanned images with no text. Text recognition (OCR) isn't supported.",
  ],
  [
    "a used-up AI allowance",
    () => vi.mocked(embedTexts).mockRejectedValue(new DailyLimitError()),
    429,
    "The free AI allowance for today is used up. It resets at 00:00 UTC.",
  ],
  [
    "an unexpected error",
    () => vi.mocked(readFile).mockRejectedValue(new Error("store is down")),
    500,
    "Something went wrong while processing this file. Upload it again.",
  ],
])(
  "%s fails the version with a reason and no chunks",
  async (_cause, arrange, status, failureReason) => {
    const { cookie } = await signUp();
    const versionId = randomUUID();
    await requestToken(cookie, { versionId });
    arrange();

    const response = await processVersion(cookie, versionId);

    expect(response.status).toBe(status);
    expect(await listDocuments(cookie)).toMatchObject([
      { versionId, status: "failed", failureReason },
    ]);
    expect(await countChunks(versionId)).toBe(0);
  },
);

test("the owner opens the original file inline and uncached", async () => {
  const { cookie } = await signUp();
  const versionId = randomUUID();
  await requestToken(cookie, { versionId, fileName: "café notes.txt" });
  const [{ id }] = await listDocuments(cookie);
  vi.mocked(openFile).mockResolvedValue(new Blob(["20 days"]).stream());

  const response = await request(app)
    .get(`/api/documents/${id}/versions/${versionId}/file`)
    .set("Cookie", cookie ?? "");

  expect(response.status).toBe(200);
  expect(response.text).toBe("20 days");
  expect(response.get("Content-Type")).toBe("text/plain; charset=utf-8");
  expect(response.get("Content-Disposition")).toBe(
    "inline; filename*=UTF-8''caf%C3%A9%20notes.txt",
  );
  expect(response.get("Cache-Control")).toBe("private, no-store");
});
