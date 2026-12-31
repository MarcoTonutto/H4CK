import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  WORLD_NATION_IDS,
  allianceNameForNation,
  deriveAllianceGroups,
  deriveSeedNationRelations,
  mapFillFromTasteLean,
  productTasteLean,
  seedNationPreferenceMap,
} from "@h4ck/shared";

describe("Nation alliances and map colors", () => {
  it("names the seed alliance groups without leftover bloc labels", () => {
    const groups = deriveAllianceGroups(deriveSeedNationRelations());
    const names = groups.map((g) => g.name).sort();
    assert.deepEqual(names, [
      "Clearwater Ports",
      "The Domo Charter",
      "The Karnath Compact",
      "The Quay Understanding",
      "The Southfield Compact",
    ]);
    assert.equal(
      allianceNameForNation("golia", groups),
      "The Karnath Compact",
    );
    assert.equal(allianceNameForNation("berendir", groups), "No alliance");
    assert.equal(allianceNameForNation("weren", groups), "No alliance");
  });

  it("gives allied nations the same politics fill from the group taste", () => {
    const relations = deriveSeedNationRelations();
    const prefs = seedNationPreferenceMap();
    const groups = deriveAllianceGroups(relations);
    for (const group of groups) {
      const avg =
        group.memberIds.reduce(
          (sum, id) => sum + productTasteLean(prefs.get(id), id),
          0,
        ) / group.memberIds.length;
      const fill = mapFillFromTasteLean(avg);
      assert.ok(fill.startsWith("#"), `${group.name} has a map color`);
      for (const id of group.memberIds) {
        const memberLean = productTasteLean(prefs.get(id), id);
        assert.ok(
          Math.abs(memberLean - avg) < 8,
          `${id} taste stays close to ${group.name}`,
        );
      }
    }
  });

  it("paints left-leaning tastes cooler than right-leaning tastes", () => {
    const prefs = seedNationPreferenceMap();
    const golia = productTasteLean(prefs.get("golia"), "golia");
    const domo = productTasteLean(prefs.get("domo"), "domo");
    assert.ok(golia > 20, "Golia likes right-side products");
    assert.ok(domo < -20, "Domo likes left-side products");
    assert.notEqual(
      mapFillFromTasteLean(golia),
      mapFillFromTasteLean(domo),
    );
  });

  it("covers every nation with a lore entry", async () => {
    const { NATION_LORE } = await import("@h4ck/shared");
    for (const id of WORLD_NATION_IDS) {
      const lore = NATION_LORE[id];
      assert.ok(lore.description.length > 40, `${id} description`);
      assert.ok(lore.history.length > 40, `${id} history`);
      assert.equal(lore.description.includes("—"), false);
      assert.equal(lore.history.includes("—"), false);
      assert.equal(lore.description.includes("–"), false);
      assert.equal(lore.history.includes("–"), false);
      assert.equal(
        /\b(Pact|Axis|Circle)\b/.test(lore.description + lore.history),
        false,
        `${id} leftover bloc label`,
      );
    }
  });
});
