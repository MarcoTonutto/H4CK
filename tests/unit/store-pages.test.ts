/**
 * Store product pages must cover every catalog app, keep shop copy plain,
 * and point at real screenshot files.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  STORE_APP_PAGES,
  STORE_CATALOG_IDS,
  STORE_CATALOG,
} from "@h4ck/shared";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PUBLIC = join(ROOT, "apps/web/public");

const BANNED = [
  "unlock your potential",
  "seamless",
  "elevate",
  "dive in",
  "npc",
  "bbm",
  "gn23",
];

describe("Store product pages", () => {
  it("covers every Store catalog app and no extras", () => {
    assert.deepEqual(
      Object.keys(STORE_APP_PAGES).sort(),
      [...STORE_CATALOG_IDS].sort(),
    );
  });

  it("keeps names and prices on the catalog, with shop copy and screenshots", () => {
    for (const id of STORE_CATALOG_IDS) {
      const listing = STORE_CATALOG[id];
      const page = STORE_APP_PAGES[id];
      assert.equal(page.id, id);
      assert.ok(page.subtitle.trim().length > 0, `${id} subtitle`);
      assert.ok(page.about.length >= 2, `${id} about`);
      assert.ok(page.screenshots.length >= 1, `${id} screenshots`);
      const blob = [page.subtitle, ...page.about].join("\n");
      assert.equal(blob.includes("\u2014"), false, `${id} em dash`);
      assert.equal(blob.includes("\u2013"), false, `${id} en dash`);
      const lower = blob.toLowerCase();
      for (const phrase of BANNED) {
        assert.equal(
          lower.includes(phrase),
          false,
          `${id} banned phrase: ${phrase}`,
        );
      }
      assert.ok(listing.name.length > 0);
      for (const shot of page.screenshots) {
        assert.match(shot.src, /^\/store\/screenshots\/[a-z0-9-]+\.webp$/);
        assert.ok(shot.alt.trim().length > 0, `${id} alt`);
        const file = join(PUBLIC, shot.src.replace(/^\//, ""));
        assert.equal(existsSync(file), true, `missing ${file}`);
      }
    }
  });
});
