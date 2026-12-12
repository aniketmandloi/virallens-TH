import { randomUUID } from "node:crypto";
import request from "supertest";
import app from "../src/index.ts";

const webOrigin = process.env.WEB_ORIGIN ?? "";
export const password = "correct horse";

export function post(path: string, body: object, cookie = "") {
  return request(app)
    .post(`/api/auth${path}`)
    .set("Origin", webOrigin)
    .set("Cookie", cookie)
    .send(body);
}

export async function signUp(email = `${randomUUID()}@example.com`) {
  const response = await post("/sign-up/email", { name: "", email, password });
  const [setCookie] = response.get("Set-Cookie") ?? [];
  return { email, response, setCookie, cookie: setCookie?.split(";")[0] };
}
