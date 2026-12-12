import type { ErrorRequestHandler, RequestHandler } from "express";
import pino from "pino";

export const logger = pino(
  { base: { environment: process.env.APP_ENV } },
  process.stdout,
);

export const logRequest: RequestHandler = (req, res, next) => {
  const startedAt = performance.now();
  const { method, path } = req;
  res.on("finish", () => {
    logger.info(
      {
        method,
        path,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - startedAt),
      },
      "request",
    );
  });
  next();
};

// Logs only the stack: driver errors carry row contents in their other fields.
export const handleError: ErrorRequestHandler = (
  error: Error,
  _req,
  res,
  next,
) => {
  logger.error({ stack: error.stack }, "unhandled error");
  if (res.headersSent) {
    next(error);
    return;
  }
  res.status(500).json({ error: "Internal server error" });
};
