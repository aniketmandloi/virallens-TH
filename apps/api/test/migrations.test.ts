import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

test("the migrations leave an empty database able to compare vectors", async () => {
  const { rows } = await client.query(
    "SELECT '[1,0]'::vector <=> '[0,1]'::vector AS cosine_distance",
  );

  expect(rows).toEqual([{ cosine_distance: 1 }]);
});

test("deleting a user deletes their sessions and accounts", async () => {
  const { rows } = await client.query(
    `INSERT INTO "user" ("name", "email", "emailVerified")
     VALUES ('', 'cascade@example.com', false) RETURNING "id"`,
  );
  const userId = rows[0].id;
  await client.query(
    `INSERT INTO "session" ("expiresAt", "token", "updatedAt", "userId")
     VALUES (now(), 'cascade-token', now(), $1)`,
    [userId],
  );
  await client.query(
    `INSERT INTO "account" ("accountId", "providerId", "updatedAt", "userId")
     VALUES ($1::text, 'credential', now(), $1::uuid)`,
    [userId],
  );

  await client.query(`DELETE FROM "user" WHERE "id" = $1`, [userId]);

  const remaining = await client.query(
    `SELECT "id" FROM "session" WHERE "userId" = $1
     UNION ALL SELECT "id" FROM "account" WHERE "userId" = $1`,
    [userId],
  );
  expect(remaining.rows).toEqual([]);
});
