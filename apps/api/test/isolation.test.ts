import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeAll, expect, test, vi } from "vitest";
import { openFile } from "../src/files.ts";
import app from "../src/index.ts";
import { signUp } from "./accounts.ts";
import { listDocuments, processVersion, requestToken } from "./uploads.ts";

vi.mock("../src/files.ts");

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

test("another user's version id gets no upload token", async () => {
  const response = await requestToken(stranger, { versionId });

  expect(response.body).not.toHaveProperty("clientToken");
  expect(await listDocuments(stranger)).toEqual([]);
});

test("an id that is not a UUID is not found", async () => {
  expect((await processVersion(owner, "1")).status).toBe(404);
});
