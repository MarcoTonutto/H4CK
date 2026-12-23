import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dataDossierFamily } from "../../apps/web/src/lib/bbmDataDossier.ts";

describe("BigBlackMarket data dossiers", () => {
  it("uses a person file for players and person NPCs, and distinct files for companies and nations", () => {
    assert.equal(dataDossierFamily("player"), "person");
    assert.equal(dataDossierFamily("npc"), "person");
    assert.equal(dataDossierFamily("company"), "company");
    assert.equal(dataDossierFamily("state"), "nation");
  });
});
