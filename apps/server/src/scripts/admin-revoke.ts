/**
 * Revoke the admin role by UserFaces nick (CLI only).
 * Usage: npm run admin:revoke -- <UserFacesNick>
 */
import "dotenv/config";
import { revokeAdminByNick } from "../economy/admin.js";
import { pool } from "../db/pool.js";

async function main() {
  const nick = process.argv[2];
  if (!nick || nick.startsWith("-")) {
    console.error("Usage: npm run admin:revoke -- <UserFacesNick>");
    process.exit(1);
  }

  try {
    const result = await revokeAdminByNick(nick);
    console.log(
      `Admin revoked from ${result.nick} (${result.email}). Admin app removed.`,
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
