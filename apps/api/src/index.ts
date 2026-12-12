import { toNodeHandler } from "better-auth/node";
import express, { type ErrorRequestHandler } from "express";
import { auth, requireSession } from "./auth.ts";
import { handleError, logRequest } from "./logging.ts";
import { DailyLimitError } from "./models.ts";
import { documents } from "./routes/documents.ts";
import { threads } from "./routes/threads.ts";
import { uploads } from "./routes/uploads.ts";

const app = express();

app.use(logRequest);

app.get("/api/health", (_req, res) => {
  res.json({ commit: process.env.COMMIT_SHA });
});

// Better Auth reads the raw request body, so body parsers go after it.
app.all("/api/auth/*splat", toNodeHandler(auth));

// Every route registered below this needs a session.
app.use(requireSession);
app.use(express.json());
app.use("/api/uploads", uploads);
app.use("/api/documents", documents);
app.use("/api/threads", threads);

const handleDailyLimit: ErrorRequestHandler = (error, _req, res, next) => {
  if (!(error instanceof DailyLimitError)) {
    next(error);
    return;
  }
  res.status(429).json({ error: error.message });
};

app.use(handleDailyLimit);
app.use(handleError);

export default app;
