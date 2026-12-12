import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { expect, test, vi } from "vitest";
import app from "../src/index.ts";
import { handleError } from "../src/logging.ts";

function captureLogs() {
  const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  return () => write.mock.calls.map(([line]) => JSON.parse(String(line)));
}

test("each request logs one JSON line without its query string", async () => {
  const logs = captureLogs();

  await request(app).get("/api/health?question=secret");

  expect(logs()).toEqual([
    {
      level: 30,
      time: expect.any(Number),
      environment: "test",
      method: "GET",
      path: "/api/health",
      status: 200,
      durationMs: expect.any(Number),
      msg: "request",
    },
  ]);
});

test("an unhandled error logs its stack and hides it from the caller", async () => {
  const failingApp = express();
  failingApp.get("/", () => {
    throw Object.assign(new Error("query failed"), { detail: "row contents" });
  });
  failingApp.use(handleError);
  const logs = captureLogs();

  const response = await request(failingApp).get("/");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({ error: "Internal server error" });
  expect(logs()).toEqual([
    {
      level: 50,
      time: expect.any(Number),
      environment: "test",
      stack: expect.stringContaining("Error: query failed"),
      msg: "unhandled error",
    },
  ]);
});

test("signing up twice with one email logs neither the email nor the password", async () => {
  const account = {
    name: "",
    email: `${randomUUID()}@example.com`,
    password: "correct horse",
  };
  const logs = captureLogs();
  const consoleCalls = [
    vi.spyOn(console, "log"),
    vi.spyOn(console, "warn"),
    vi.spyOn(console, "error"),
  ];

  await request(app).post("/api/auth/sign-up/email").send(account);
  const repeat = await request(app)
    .post("/api/auth/sign-up/email")
    .send(account);

  expect(repeat.status).toBe(422);
  expect(JSON.stringify(logs())).not.toMatch(
    new RegExp(`${account.email}|${account.password}`),
  );
  for (const call of consoleCalls) expect(call).not.toHaveBeenCalled();
});
