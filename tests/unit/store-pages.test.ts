/**
 * Store product pages: every catalog app has copy, no dashes as pauses,
 * and no invented catalog ids.
 */
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  STORE_CATALOG_IDS,
  STORE_PAGE_COPY,
  storePageShotPaths,
} from "@h4ck/shared";

const SHOT_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../apps/web/public/store-shots",
);

const PAUSE_DASH = /[\u2013\u2014]/;
const ABBREV = /\b(NPC|P2P|BBM|GN23|IPO|Sec|lv)\b/;

describe("Store product pages", () => {
  it("covers every Store catalog app", () => {
    for (const id of STORE_CATALOG_IDS) {
      const page = STORE_PAGE_COPY[id];
      assert.equal(page.id, id);
      assert.ok(page.subtitle.length > 0, `${id} subtitle`);
      assert.ok(page.about.length >= 2, `${id} about`);
      assert.ok(page.whenYouUse.length >= 2, `${id} whenYouUse`);
      const shots = storePageShotPaths(id);
      assert.equal(shots.length, 2);
      assert.equal(shots[0], `/store-shots/${id}-1.webp`);
      for (const src of shots) {
        const file = src.replace("/store-shots/", "");
        assert.equal(existsSync(join(SHOT_DIR, file)), true, file);
      }
    }
  });

  it("uses short English without pause dashes or abbreviations", () => {
    for (const id of STORE_CATALOG_IDS) {
      const page = STORE_PAGE_COPY[id];
      const texts = [page.subtitle, ...page.about, ...page.whenYouUse];
      for (const text of texts) {
        assert.equal(PAUSE_DASH.test(text), false, `${id}: ${text}`);
        assert.equal(ABBREV.test(text), false, `${id}: ${text}`);
      }
    }
  });
});
