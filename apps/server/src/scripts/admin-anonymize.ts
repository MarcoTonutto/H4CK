/**
 * Close a player account the same way Delete my account does.
 * Use this when someone asks by email. There is no email sender in this alpha.
 *
 * Usage:
 *   npm run admin:anonymize -- --nick Name --confirm DELETE
 *   npm run admin:anonymize -- --email person@example.com --confirm DELETE
 */
import "dotenv/config";
import { ADMIN_DELETE_CONFIRM_PHRASE } from "@h4ck/shared";
import { anonymizeAccount } from "../auth/anonymize.js";
import { pool } from "../db/pool.js";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function main() {
  const nick = arg("--nick");
  const email = arg("--email")?.trim().toLowerCase();
  const confirm = arg("--confirm");
  if ((!nick && !email) || nick?.startsWith("-") || email?.startsWith("-")) {
    console.error(
      "Usage: npm run admin:anonymize -- --nick Name --confirm DELETE",
    );
    console.error(
      "   or: npm run admin:anonymize -- --email person@example.com --confirm DELETE",
    );
    process.exit(1);
  }
  if (confirm !== ADMIN_DELETE_CONFIRM_PHRASE) {
    console.error(`Refused. Pass --confirm ${ADMIN_DELETE_CONFIRM_PHRASE}`);
    process.exit(1);
  }

  const { rows } = await pool.query<{
    id: string;
    email: string | null;
    nick: string | null;
    anonymized_at: Date | null;
  }>(
    nick
      ? `SELECT a.id, a.email, p.nick, a.anonymized_at
         FROM accounts a
         JOIN userfaces_profiles p ON p.account_id = a.id
         WHERE p.nick_lower = lower($1)`
      : `SELECT a.id, a.email, p.nick, a.anonymized_at
         FROM accounts a
         LEFT JOIN userfaces_profiles p ON p.account_id = a.id
         WHERE a.email = $1`,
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
    const result = await anonymizeAccount({
      accountId: target.id,
      actorAccountId: null,
      actorLabel: "cli",
    });
    console.log(
      `Closed ${target.nick ?? target.email ?? target.id}. Public name is now ${result.publicName}. Company: ${result.company}. Syndicate: ${result.syndicate}.`,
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
