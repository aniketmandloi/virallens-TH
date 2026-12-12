import { toNodeHandler } from "better-auth/node";
import express from "express";
import { auth, requireSession } from "./auth.ts";
import { handleError, logRequest } from "./logging.ts";

const app = express();

app.use(logRequest);

app.get("/api/health", (_req, res) => {
  res.json({ commit: process.env.COMMIT_SHA });
});

// Better Auth reads the raw request body, so body parsers go after it.
app.all("/api/auth/*splat", toNodeHandler(auth));

// Every route registered below this needs a session.
app.use(requireSession);

app.use(handleError);

export default app;
