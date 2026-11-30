import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATION_ID = "001_minimal_alpha";

function resolveSchemaPath(): string {
  const candidates = [
    join(__dirname, "schema.sql"),
    join(__dirname, "../../src/db/schema.sql"),
    join(process.cwd(), "src/db/schema.sql"),
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new Error(`schema.sql not found (tried: ${candidates.join(", ")})`);
  }
  return found;
}

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const { rows } = await client.query<{ id: string }>(
      "SELECT id FROM schema_migrations WHERE id = $1",
      [MIGRATION_ID],
    );
    if (rows.length > 0) {
      console.log(`Migration ${MIGRATION_ID} already applied`);
      return;
    }

    const sql = readFileSync(resolveSchemaPath(), "utf8");
    await client.query("BEGIN");
    await client.query(sql);
    await client.query(
      "INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT DO NOTHING",
      [MIGRATION_ID],
    );
    await client.query("COMMIT");
    console.log(`Applied migration ${MIGRATION_ID}`);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
