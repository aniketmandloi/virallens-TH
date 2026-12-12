import request from "supertest";
import { expect, test } from "vitest";
import app from "../src/index.ts";

test("GET /api/health reports the commit of the running build", async () => {
  const response = await request(app).get("/api/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ commit: "test-commit" });
});
