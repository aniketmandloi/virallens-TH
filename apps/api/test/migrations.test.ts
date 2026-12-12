import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";

const database = `virallens_test_${randomUUID().replaceAll("-", "")}`;
const server = new pg.Client({ connectionString: process.env.DATABASE_URL });
const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
databaseUrl.pathname = database;

beforeAll(async () => {
  await server.connect();
  await server.query(`CREATE DATABASE ${database}`);
});

afterAll(async () => {
  await server.query(`DROP DATABASE ${database} WITH (FORCE)`);
  await server.end();
});

test("the migrations leave an empty database able to compare vectors", async () => {
  execFileSync("pnpm", ["migrate"], {
    env: { ...process.env, DATABASE_URL: databaseUrl.href },
  });

  const client = new pg.Client({ connectionString: databaseUrl.href });
  await client.connect();
  const { rows } = await client.query(
    "SELECT '[1,0]'::vector <=> '[0,1]'::vector AS cosine_distance",
  );
  await client.end();

  expect(rows).toEqual([{ cosine_distance: 1 }]);
});
