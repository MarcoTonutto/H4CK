/**
 * Home layout merge: saved order, unlock append, widget gates.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  homeItemKey,
  parseHomeItemKey,
  resolveHomeLayout,
  sanitizeHomeLayoutKeys,
} from "../../packages/shared/src/home-layout.ts";

describe("home-layout", () => {
  it("usa l'ordine di default senza salvataggio", () => {
    const layout = resolveHomeLayout(null, ["store", "userfaces", "moneybank"]);
    assert.deepEqual(
      layout.map(homeItemKey),
      ["app:store", "app:userfaces", "app:moneybank", "widget:bank"],
    );
  });

  it("mette le app e i widget appena sbloccati in coda", () => {
    const saved = ["app:userfaces", "app:store"];
    const layout = resolveHomeLayout(saved, [
      "store",
      "userfaces",
      "moneybank",
      "h4ck",
    ]);
    assert.deepEqual(
      layout.map(homeItemKey),
      [
        "app:userfaces",
        "app:store",
        "app:moneybank",
        "app:h4ck",
        "widget:bank",
      ],
    );
  });

  it("nasconde i widget se l'app richiesta non e installata", () => {
    const saved = [
      "widget:bank",
      "app:store",
      "widget:hack",
      "app:userfaces",
    ];
    const layout = resolveHomeLayout(saved, ["store", "userfaces"]);
    assert.deepEqual(
      layout.map(homeItemKey),
      ["app:store", "app:userfaces"],
    );
  });

  it("ignora la chiave legacy widget hack e i duplicati", () => {
    const keys = sanitizeHomeLayoutKeys(
      [
        "app:store",
        "nope",
        "app:store",
        "widget:bank",
        "widget:hack",
        "app:moneybank",
        "app:h4ck",
      ],
      ["store", "userfaces", "moneybank", "h4ck"],
    );
    assert.deepEqual(keys, [
      "app:store",
      "widget:bank",
      "app:moneybank",
      "app:h4ck",
      "app:userfaces",
    ]);
  });

  it("accetta id app legacy senza prefisso", () => {
    assert.deepEqual(parseHomeItemKey("store"), {
      kind: "app",
      id: "store",
    });
  });

  it("non mostra GlobalNews23 finche non e installata", () => {
    const without = resolveHomeLayout(null, ["store", "userfaces", "moneybank"]);
    assert.equal(
      without.some((item) => item.kind === "app" && item.id === "globalnews23"),
      false,
    );
    const withNews = resolveHomeLayout(null, [
      "store",
      "userfaces",
      "moneybank",
      "globalnews23",
    ]);
    assert.equal(
      withNews.some((item) => item.kind === "app" && item.id === "globalnews23"),
      true,
    );
  });
});
