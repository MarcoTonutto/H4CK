/**
 * Build/CI check: version.json exists after vite build, and pure update
 * helpers agree on mismatch detection.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const versionPath = join(root, "dist", "version.json");

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
}

assert(existsSync(versionPath), `${versionPath} missing — run web build first`);
const payload = JSON.parse(readFileSync(versionPath, "utf8"));
assert(
  typeof payload.buildId === "string" && payload.buildId.length > 0,
  "version.json.buildId must be a non-empty string",
);

// Mirror parse/isNewer from clientUpdate.ts (no DOM / Vite define here).
function parseVersionPayload(raw) {
  if (!raw || typeof raw !== "object") return null;
  const buildId = raw.buildId;
  if (typeof buildId !== "string" || buildId.length < 1) return null;
  return buildId;
}
function isNewerBuild(remote, local) {
  return remote !== local;
}

assert(parseVersionPayload(null) === null, "null payload");
assert(parseVersionPayload({}) === null, "empty object");
assert(parseVersionPayload({ buildId: payload.buildId }) === payload.buildId, "parse ok");
assert(isNewerBuild("a", "b") === true, "mismatch is newer");
assert(isNewerBuild(payload.buildId, payload.buildId) === false, "same is not newer");

console.log(`OK client-update version.json buildId=${payload.buildId}`);
