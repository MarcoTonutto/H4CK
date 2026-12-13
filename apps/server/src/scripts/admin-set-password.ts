/**
 * Set a new password by hand. This alpha does not send email.
 * The player writes to the operator. The operator runs this command.
 *
 * Usage:
 *   npm run admin:set-password -- --nick Name --password 'new-secret'
 *   npm run admin:set-password -- --email person@example.com --password 'new-secret'
 */
import "dotenv/config";
import { setAccountPassword } from "../auth/service.js";
import { pool } from "../db/pool.js";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function main() {
  const nick = arg("--nick");
  const email = arg("--email")?.trim().toLowerCase();
  const password = arg("--password");
  if (
    (!nick && !email) ||
    nick?.startsWith("-") ||
    email?.startsWith("-") ||
    !password ||
    password.startsWith("-")
  ) {
    console.error(
      "Usage: npm run admin:set-password -- --nick Name --password 'new-secret'",
    );
    console.error(
      "   or: npm run admin:set-password -- --email person@example.com --password 'new-secret'",
    );
    process.exit(1);
  }

  const { rows } = await pool.query<{
    id: string;
    anonymized_at: Date | null;
  }>(
    nick
      ? `SELECT a.id, a.anonymized_at
         FROM accounts a
         JOIN userfaces_profiles p ON p.account_id = a.id
         WHERE p.nick_lower = lower($1)`
      : `SELECT id, anonymized_at FROM accounts WHERE email = $1`,
    [nick ?? email],
  );
  const target = rows[0];
  if (!target) {
    console.error("Player not found");
    process.exit(1);
  }
  if (target.anonymized_at) {
    console.error("This account is already closed");
    process.exit(1);
  }

  try {
    await setAccountPassword(target.id, password);
    console.log("Password updated. Existing sessions were closed. No email was sent.");
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed: ${message}`);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
