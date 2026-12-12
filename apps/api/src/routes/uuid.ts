import type { RequestParamHandler } from "express";

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
  );
}

// Postgres refuses to compare a uuid column with anything else, and no row has such an id.
export const requireUuid: RequestParamHandler = (_req, res, next, value) => {
  if (!isUuid(value)) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  next();
};
