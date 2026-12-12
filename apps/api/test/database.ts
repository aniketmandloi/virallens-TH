import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";

// Vitest runs this once before it starts the test workers, which inherit the new DATABASE_URL.
export default async function createMigratedDatabase() {
  const database = `virallens_test_${randomUUID().replaceAll("-", "")}`;
  const server = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  databaseUrl.pathname = database;

  await server.connect();
  await server.query(`CREATE DATABASE ${database}`);
  process.env.DATABASE_URL = databaseUrl.href;
  execFileSync("pnpm", ["migrate"]);

  return async () => {
    await server.query(`DROP DATABASE ${database} WITH (FORCE)`);
    await server.end();
  };
}
