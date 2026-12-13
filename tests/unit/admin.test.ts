/**
 * Admin helpers: confirmation phrase, Store exclusion, audit action names.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ADMIN_AUDIT_ACTIONS,
  ADMIN_DELETE_CONFIRM_PHRASE,
  ADMIN_MONEY_LEDGER_KIND,
  ADMIN_PLAYER_SORT_KEYS,
  isAdminAuditAction,
  isAdminDeleteConfirmPhrase,
  isAdminPlayerSortKey,
  OS_APPS,
  STORE_CATALOG_IDS,
} from "../../packages/shared/src/index.ts";

describe("admin shared", () => {
  it("conferma cancellazione solo con la frase esatta DELETE", () => {
    assert.equal(ADMIN_DELETE_CONFIRM_PHRASE, "DELETE");
    assert.equal(isAdminDeleteConfirmPhrase("DELETE"), true);
    assert.equal(isAdminDeleteConfirmPhrase(" DELETE "), true);
    assert.equal(isAdminDeleteConfirmPhrase("delete"), false);
    assert.equal(isAdminDeleteConfirmPhrase("YES"), false);
  });

  it("Admin non e nel catalogo Store", () => {
    assert.ok("admin" in OS_APPS);
    assert.equal(OS_APPS.admin.name, "Admin");
    assert.equal(
      (STORE_CATALOG_IDS as readonly string[]).includes("admin"),
      false,
    );
  });

  it("chiavi di ordinamento lista giocatori sono note", () => {
    assert.ok(ADMIN_PLAYER_SORT_KEYS.includes("money"));
    assert.ok(ADMIN_PLAYER_SORT_KEYS.includes("netWorth"));
    assert.ok(ADMIN_PLAYER_SORT_KEYS.includes("playerLevel"));
    assert.equal(isAdminPlayerSortKey("createdAt"), true);
    assert.equal(isAdminPlayerSortKey("unknown"), false);
  });

  it("azioni audit e ledger kind sono fissi", () => {
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("grant_admin"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("adjust_money"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("delete_account"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("create_invite"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("consume_invite"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("revoke_invite"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("report_ignore"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("report_warn"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("report_mute"));
    assert.ok(ADMIN_AUDIT_ACTIONS.includes("report_block"));
    assert.equal(isAdminAuditAction("adjust_money"), true);
    assert.equal(isAdminAuditAction("create_invite"), true);
    assert.equal(isAdminAuditAction("remove_figa_score"), false);
    assert.equal(ADMIN_MONEY_LEDGER_KIND, "admin_adjust");
  });
});
