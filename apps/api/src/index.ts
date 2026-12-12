import express from "express";
import { handleError, logRequest } from "./logging.ts";

const app = express();

app.use(logRequest);

app.get("/api/health", (_req, res) => {
  res.json({ commit: process.env.COMMIT_SHA });
});

app.use(handleError);

export default app;
