/**
 * Create, list, or revoke one-time invite codes (command line).
 * Usage:
 *   npm run admin:invite
 *   npm run admin:invite -- --list
 *   npm run admin:invite -- --revoke <invite-id>
 *
 * The full code is printed only when creating. List shows prefix and status.
 */
import "dotenv/config";
import {
  createInviteCode,
  listInviteCodes,
  revokeInviteCode,
} from "../auth/invites.js";
import { pool } from "../db/pool.js";

function printUsage(): void {
  console.error(
    "Usage: npm run admin:invite\n" +
      "       npm run admin:invite -- --list\n" +
      "       npm run admin:invite -- --revoke <invite-id>",
  );
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const command = args[0];

  try {
    if (!command) {
      const created = await createInviteCode({
        actorAccountId: null,
        actorLabel: "cli",
      });
      console.log(
        "Invite created. Copy this code now; it will not be shown again.",
      );
      console.log(created.code);
      console.log(`id=${created.id} prefix=${created.prefix}`);
      return;
    }

    if (command === "--list" || command === "list") {
      const invites = await listInviteCodes();
      if (invites.length === 0) {
        console.log("No invite codes.");
        return;
      }
      for (const row of invites) {
        const who =
          row.status === "used"
            ? ` usedBy=${row.usedByNick ?? row.usedByEmail ?? row.usedByAccountId}`
            : "";
        console.log(
          `${row.id}  ${row.prefix}...  ${row.status}  created=${row.createdAt}${who}`,
        );
      }
      return;
    }

    if (command === "--revoke" || command === "revoke") {
      const id = args[1];
      if (!id || id.startsWith("-")) {
        printUsage();
        process.exit(1);
      }
      const result = await revokeInviteCode(id, {
        actorAccountId: null,
        actorLabel: "cli",
      });
      console.log(`Invite ${result.id} ${result.status}.`);
      return;
    }

    printUsage();
    process.exit(1);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed: ${message}`);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
