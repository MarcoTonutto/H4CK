/**
 * MoneyBank ledger → OS notification copy + channel helpers.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatMoneySigned,
  isMessageNotificationKind,
  MONEY_NOTIFY_GROUP_WINDOW_MS,
  moneyMoveReason,
  moneyNotificationCopy,
  moneyNotificationOsKind,
} from "@h4ck/shared";

describe("money notification copy", () => {
  it("formats signed amounts with thousands separators", () => {
    assert.equal(formatMoneySigned(1500), "+1,500");
    assert.equal(formatMoneySigned(-10000), "-10,000");
    assert.equal(formatMoneySigned(420), "+420");
  });

  it("maps NPC data sales to concrete sell copy", () => {
    assert.equal(
      moneyMoveReason("npc_data_sale", "NPC buyer · DunaTheDog ×15"),
      "sold 15 data on DunaTheDog",
    );
  });

  it("maps Hidden Port and Store kinds", () => {
    assert.equal(
      moneyMoveReason("hidden_port", "Hidden Port vs Alice"),
      "Hidden Port vs Alice",
    );
    assert.equal(
      moneyMoveReason("store_install", "Installed H4CK"),
      "Store: H4CK",
    );
  });

  it("builds salary and money_move payloads", () => {
    const salary = moneyNotificationCopy({
      amount: 420,
      kind: "salary_full",
      memo: "Daily salary - Software Engineer - 2026-12-06",
    });
    assert.equal(salary.osKind, "salary");
    assert.equal(salary.title, "Salary deposited");
    assert.match(salary.body, /^\+420 money:/);

    const absence = moneyNotificationCopy({
      amount: 126,
      kind: "salary_partial",
      memo: "Absence salary (30%) - Software Engineer - 2026-12-05",
    });
    assert.equal(absence.title, "Pay after a missed day");

    const spend = moneyNotificationCopy({
      amount: -10000,
      kind: "hidden_port",
      memo: "Hidden Port vs Alice",
    });
    assert.equal(spend.osKind, "money_move");
    assert.equal(spend.title, "-10,000 money");
    assert.equal(spend.body, "Hidden Port vs Alice");
  });

  it("notes grouped bursts in the body", () => {
    const grouped = moneyNotificationCopy({
      amount: -300,
      kind: "ai_agent_run",
      memo: "DataCrawlers run cost",
      groupedCount: 3,
    });
    assert.equal(grouped.title, "-300 money");
    assert.match(grouped.body, /\(3 moves\)/);
  });

  it("keeps the 2s fold window constant", () => {
    assert.equal(MONEY_NOTIFY_GROUP_WINDOW_MS, 2_000);
    assert.equal(moneyNotificationOsKind("salary_partial"), "salary");
    assert.equal(moneyNotificationOsKind("market_buy"), "money_move");
  });
});

describe("notification channels", () => {
  it("routes chat to messages and money to alerts", () => {
    assert.equal(isMessageNotificationKind("chat_message"), true);
    assert.equal(isMessageNotificationKind("money_move"), false);
    assert.equal(isMessageNotificationKind("salary"), false);
    assert.equal(isMessageNotificationKind("hack_complete"), false);
  });
});
