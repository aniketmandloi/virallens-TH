import pg from "pg";
import { logger } from "./logging.ts";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Without a listener, Postgres closing an idle connection ends the process.
pool.on("error", (error) => {
  logger.error({ stack: error.stack }, "idle database connection failed");
});

export async function inTransaction(
  work: (client: pg.PoolClient) => Promise<void>,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await work(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
