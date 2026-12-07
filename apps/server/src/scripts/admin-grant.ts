/**
 * Grant the admin role by UserFaces nick (CLI only).
 * Usage: npm run admin:grant -- <UserFacesNick>
 */
import "dotenv/config";
import { grantAdminByNick } from "../economy/admin.js";
import { pool } from "../db/pool.js";

async function main() {
  const nick = process.argv[2];
  if (!nick || nick.startsWith("-")) {
    console.error("Usage: npm run admin:grant -- <UserFacesNick>");
    process.exit(1);
  }

  try {
    const result = await grantAdminByNick(nick);
    console.log(
      `Admin granted to ${result.nick} (${result.email}). Admin app installed.`,
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed: ${message}`);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
