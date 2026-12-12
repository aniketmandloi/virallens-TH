import pg from "pg";
import { logger } from "./logging.ts";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Without a listener, Postgres closing an idle connection ends the process.
pool.on("error", (error) => {
  logger.error({ stack: error.stack }, "idle database connection failed");
});
