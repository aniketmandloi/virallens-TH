import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
import type { RequestHandler } from "express";
import { pool } from "./database.ts";
import { deleteFiles } from "./files.ts";
import { logger } from "./logging.ts";
import { listBlobPathnames } from "./store/documents.ts";

// The web app's rewrite hides each visitor's address, so everyone shares one rate limit.
const sharedLimit = { window: 10, max: 30 };

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [process.env.WEB_ORIGIN ?? ""],
  database: pool,
  advanced: { database: { generateId: "uuid" } },
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  user: {
    deleteUser: {
      enabled: true,
      // Throwing here keeps the account, so no file is left without an owner.
      beforeDelete: async (user) =>
        deleteFiles(await listBlobPathnames(user.id)),
    },
  },
  hooks: {
    // Better Auth lets a session younger than a day delete the account without the password.
    before: createAuthMiddleware(async ({ path, body }) => {
      if (path === "/delete-user" && !body?.password) {
        throw new APIError("BAD_REQUEST", {
          code: "INVALID_PASSWORD",
          message: "Invalid password",
        });
      }
    }),
  },
  rateLimit: {
    customRules: {
      "/sign-in/*": sharedLimit,
      "/sign-up/*": sharedLimit,
      "/get-session": false,
    },
  },
  logger: {
    // Emails appear only in info messages, which the default level leaves out. Driver errors
    // carry row contents, so only the stack is kept.
    log: (level, message, ...details) => {
      const error = details.find((detail) => detail instanceof Error);
      logger[level]({ stack: error?.stack }, message);
    },
  },
  // Otherwise Better Auth prints unexpected errors, row contents included, to the console.
  onAPIError: { throw: true },
});

export const requireSession: RequestHandler = async (req, res, next) => {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
  });
  if (!session) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  res.locals.userId = session.user.id;
  next();
};
