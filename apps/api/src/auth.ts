import { betterAuth } from "better-auth";
import { fromNodeHeaders } from "better-auth/node";
import type { RequestHandler } from "express";
import { pool } from "./database.ts";
import { logger } from "./logging.ts";

// The web app's rewrite hides each visitor's address, so everyone shares one rate limit.
const sharedLimit = { window: 10, max: 30 };

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: [process.env.WEB_ORIGIN ?? ""],
  database: pool,
  advanced: { database: { generateId: "uuid" } },
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  user: { deleteUser: { enabled: true } },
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
