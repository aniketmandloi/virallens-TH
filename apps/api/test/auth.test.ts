import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, test } from "vitest";
import app from "../src/index.ts";

const webOrigin = process.env.WEB_ORIGIN ?? "";
const password = "correct horse";

function post(path: string, body: object, cookie = "") {
  return request(app)
    .post(`/api/auth${path}`)
    .set("Origin", webOrigin)
    .set("Cookie", cookie)
    .send(body);
}

async function signUp(email = `${randomUUID()}@example.com`) {
  const response = await post("/sign-up/email", { name: "", email, password });
  const [setCookie] = response.get("Set-Cookie") ?? [];
  return { email, response, setCookie, cookie: setCookie?.split(";")[0] };
}

function openPrivateRoute(cookie = "") {
  return request(app).get("/api/private").set("Cookie", cookie);
}

test("signing up starts a session in an httpOnly, SameSite=Lax cookie", async () => {
  const { email, response, setCookie, cookie } = await signUp();

  expect(response.status).toBe(200);
  expect(setCookie).toMatch(/; HttpOnly/);
  expect(setCookie).toMatch(/; SameSite=Lax/);

  const session = await request(app)
    .get("/api/auth/get-session")
    .set("Cookie", cookie ?? "");
  expect(session.body.user.email).toBe(email);
});

test("a 7-character password is refused", async () => {
  const response = await post("/sign-up/email", {
    name: "",
    email: `${randomUUID()}@example.com`,
    password: "1234567",
  });

  expect(response.status).toBe(400);
  expect(response.body.code).toBe("PASSWORD_TOO_SHORT");
  expect(response.get("Set-Cookie")).toBeUndefined();
});

test("a request from an untrusted origin is refused", async () => {
  const { email } = await signUp();

  const response = await post("/sign-in/email", { email, password }).set(
    "Origin",
    "https://attacker.example",
  );

  expect(response.status).toBe(403);
  expect(response.body.code).toBe("INVALID_ORIGIN");
});

test("a wrong password and an unknown email get the same answer", async () => {
  const { email } = await signUp();

  const wrongPassword = await post("/sign-in/email", {
    email,
    password: "wrong horse",
  });
  const unknownEmail = await post("/sign-in/email", {
    email: `${randomUUID()}@example.com`,
    password,
  });

  expect(wrongPassword.status).toBe(401);
  expect(wrongPassword.body.code).toBe("INVALID_EMAIL_OR_PASSWORD");
  expect(unknownEmail.status).toBe(wrongPassword.status);
  expect(unknownEmail.body).toEqual(wrongPassword.body);
});

test("a private route answers 401 without a session and is reached with one", async () => {
  const { cookie } = await signUp();

  const signedOut = await openPrivateRoute();
  const signedIn = await openPrivateRoute(cookie);

  expect(signedOut.status).toBe(401);
  expect(signedOut.body).toEqual({ error: "Unauthorized" });
  expect(signedIn.status).toBe(404);
});

test("signing out ends the session, and signing in starts a new one", async () => {
  const { email, cookie } = await signUp();

  const signOut = await post("/sign-out", {}, cookie);
  expect(signOut.status).toBe(200);
  expect((await openPrivateRoute(cookie)).status).toBe(401);

  const signIn = await post("/sign-in/email", { email, password });
  const [setCookie] = signIn.get("Set-Cookie") ?? [];
  expect((await openPrivateRoute(setCookie?.split(";")[0])).status).toBe(404);
});

test("a user can delete their account, which ends every session they have", async () => {
  const { email, cookie } = await signUp();
  const signIn = await post("/sign-in/email", { email, password });
  const [otherSetCookie] = signIn.get("Set-Cookie") ?? [];

  const deletion = await post("/delete-user", { password }, cookie);

  expect(deletion.status).toBe(200);
  expect((await openPrivateRoute(cookie)).status).toBe(401);
  expect((await openPrivateRoute(otherSetCookie?.split(";")[0])).status).toBe(
    401,
  );
  expect((await post("/sign-in/email", { email, password })).status).toBe(401);
});
