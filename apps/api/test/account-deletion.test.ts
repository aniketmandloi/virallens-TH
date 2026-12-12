import { randomUUID } from "node:crypto";
import pg from "pg";
import { beforeEach, expect, test, vi } from "vitest";
import { pool } from "../src/database.ts";
import { deleteFiles, readFile } from "../src/files.ts";
import { password, post, signUp } from "./accounts.ts";
import { processVersion, requestToken } from "./uploads.ts";

vi.mock("../src/files.ts");
vi.mock("../src/models.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/models.ts")>()),
  embedTexts: async (texts: string[]) =>
    texts.map(() => Array.from({ length: 768 }, () => 1)),
}));

beforeEach(() => {
  vi.mocked(deleteFiles).mockReset();
});

async function signUpWithDocument() {
  const { email, response, cookie } = await signUp();
  const versionId = randomUUID();
  vi.mocked(readFile).mockResolvedValue(Buffer.from("20 days of leave"));
  await requestToken(cookie, { versionId });
  await processVersion(cookie, versionId);
  const userId: string = response.body.user.id;
  return { email, userId, cookie, pathname: `${versionId}/handbook.md` };
}

// Reads the schema, so that a table added later is checked too.
async function findTablesHolding(userId: string) {
  const { rows } = await pool.query<{ table: string; column: string }>(
    `SELECT "table_name" AS "table", "column_name" AS "column"
     FROM information_schema.columns
     WHERE "table_schema" = 'public'
       AND ("column_name" IN ('user_id', 'userId')
         OR ("table_name", "column_name") = ('user', 'id'))`,
  );
  const tables: string[] = [];
  for (const { table, column } of rows) {
    const { rowCount } = await pool.query(
      `SELECT 1 FROM ${pg.escapeIdentifier(table)}
       WHERE ${pg.escapeIdentifier(column)} = $1 LIMIT 1`,
      [userId],
    );
    if (rowCount) tables.push(table);
  }
  return tables.sort();
}

const tablesInUse = [
  "account",
  "chunk",
  "document",
  "document_version",
  "session",
  "user",
];

test("deleting an account deletes its files and leaves no row with its id", async () => {
  const { email, userId, cookie, pathname } = await signUpWithDocument();
  const other = await signUpWithDocument();
  expect(await findTablesHolding(userId)).toEqual(tablesInUse);

  const deletion = await post("/delete-user", { password }, cookie);

  expect(deletion.status).toBe(200);
  expect(deleteFiles).toHaveBeenCalledExactlyOnceWith([pathname]);
  expect(await findTablesHolding(userId)).toEqual([]);
  expect((await post("/sign-in/email", { email, password })).status).toBe(401);
  expect(await findTablesHolding(other.userId)).toEqual(tablesInUse);
});

test.each([
  ["a wrong password", { password: "wrong horse" }],
  ["no password", {}],
])("%s deletes nothing", async (_case, body) => {
  const { userId, cookie } = await signUpWithDocument();

  const deletion = await post("/delete-user", body, cookie);

  expect(deletion.status).toBe(400);
  expect(deletion.body.code).toBe("INVALID_PASSWORD");
  expect(deleteFiles).not.toHaveBeenCalled();
  expect(await findTablesHolding(userId)).toEqual(tablesInUse);
});

test("the password is enough however old the session is", async () => {
  const { userId, cookie } = await signUpWithDocument();
  await pool.query(
    `UPDATE "session" SET "createdAt" = now() - interval '5 days' WHERE "userId" = $1`,
    [userId],
  );

  const deletion = await post("/delete-user", { password }, cookie);

  expect(deletion.status).toBe(200);
});

test("an account whose files cannot be deleted is kept", async () => {
  const { userId, cookie } = await signUpWithDocument();
  vi.mocked(deleteFiles).mockRejectedValue(new Error("store is down"));

  const deletion = await post("/delete-user", { password }, cookie);

  expect(deletion.status).toBe(500);
  expect(await findTablesHolding(userId)).toEqual(tablesInUse);
});
