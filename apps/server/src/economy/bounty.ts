/**
 * BigBlackMarket data bounties — buy orders for exact qty on a subject.
 * Reuses listing TTL and 2%+2% fee helpers (no new design numbers).
 * Poster escrows buyer total at post; cancel/expire refunds escrow;
 * fill transfers data to poster and pays seller payout to the filler.
 */
import {
  MARKET_LISTING_TTL_DAYS,
  bigBlackMarketBuyerTotal,
  bigBlackMarketFee,
  bigBlackMarketSellerPayout,
  formatMoney,
  type MarketBounty,
  type MarketBountySubjectKind,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import {
  consumeScamPacketsLocked,
  lockUsableScamPacketsOnSubject,
  sumUsableScamQtyOnSubject,
  type PacketRow,
} from "../h4ck/packets.js";
import { assertDataGroupUnlocked } from "./itemLock.js";
import { resolvePlayerCompanyTarget } from "../h4ck/playerCompanyTarget.js";
import {
  resolvePlayerTarget,
  resolveWorldTarget,
} from "../h4ck/targets.js";
import {
  infectRecipientFromObject,
  packetInfection,
} from "./infectedObjects.js";
import { applyMoneyDelta } from "./ledger.js";
import {
  assertMemoryNotFull,
  lockMemoryRow,
} from "./memory.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";

interface BountyRow {
  id: string;
  poster_account_id: string;
  subject_kind: MarketBountySubjectKind;
  subject_id: string;
  subject_label: string;
  data_qty: number;
  price: string;
  escrow_amount: string;
  status: "active" | "filled" | "expired" | "cancelled";
  created_at: Date;
  expires_at: Date;
  filled_at: Date | null;
  filler_account_id: string | null;
  poster_nick: string | null;
}

async function requireMarketInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "bigblackmarket");
  if (!installed) {
    throw Object.assign(
      new Error("BigBlackMarket is not installed. Buy it from Store"),
      { statusCode: 403, code: "MARKET_NOT_INSTALLED" },
    );
  }
}

/** Lazily mark past-due active bounties as expired and refund escrow. */
export async function expireDueBounties(
  client?: PoolClient,
): Promise<number> {
  const ownClient = !client;
  const runner = client ?? (await pool.connect());
  try {
    if (ownClient) await runner.query("BEGIN");

    const { rows } = await runner.query<{
      id: string;
      poster_account_id: string;
      escrow_amount: string;
      subject_label: string;
      data_qty: number;
    }>(
      `SELECT id, poster_account_id, escrow_amount::text, subject_label, data_qty
       FROM market_bounties
       WHERE status = 'active'
         AND expires_at <= now()
       FOR UPDATE`,
    );

    for (const row of rows) {
      const escrow = Number(row.escrow_amount);
      await runner.query(
        `UPDATE market_bounties SET status = 'expired' WHERE id = $1`,
        [row.id],
      );
      if (escrow > 0) {
        await applyMoneyDelta(
          runner,
          row.poster_account_id,
          escrow,
          "bounty_refund",
          `BigBlackMarket bounty expired · ${row.subject_label} ×${formatMoney(Number(row.data_qty))}`,
        );
      }
    }

    if (ownClient) await runner.query("COMMIT");
    return rows.length;
  } catch (err) {
    if (ownClient) await runner.query("ROLLBACK");
    throw err;
  } finally {
    if (ownClient) runner.release();
  }
}

function bountyToView(
  row: BountyRow,
  viewerId: string,
  viewerOwnedQty: number,
): MarketBounty {
  return {
    id: row.id,
    posterAccountId: row.poster_account_id,
    posterNick: row.poster_nick ?? "Unknown",
    subjectKind: row.subject_kind,
    subjectId: row.subject_id,
    subjectLabel: row.subject_label,
    dataQty: row.data_qty,
    price: Number(row.price),
    status: row.status,
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    mine: row.poster_account_id === viewerId,
    viewerOwnedQty,
  };
}

async function resolveBountySubject(
  kind: MarketBountySubjectKind,
  subjectId: string,
): Promise<{ id: string; label: string }> {
  if (kind === "player") {
    const player = await resolvePlayerTarget(subjectId);
    if (!player) {
      throw Object.assign(new Error("Player target not found"), {
        statusCode: 404,
        code: "TARGET_NOT_FOUND",
      });
    }
    return { id: player.accountId, label: player.label };
  }

  if (kind === "company") {
    const world = await resolveWorldTarget(subjectId);
    if (world && world.kind === "company") {
      return { id: world.id, label: world.label };
    }
    const playerCo = await resolvePlayerCompanyTarget(subjectId);
    if (playerCo) {
      return { id: playerCo.id, label: playerCo.label };
    }
    throw Object.assign(new Error("Company target not found"), {
      statusCode: 404,
      code: "TARGET_NOT_FOUND",
    });
  }

  const state = await resolveWorldTarget(subjectId);
  if (!state || state.kind !== "state") {
    throw Object.assign(new Error("Nation target not found"), {
      statusCode: 404,
      code: "TARGET_NOT_FOUND",
    });
  }
  return { id: state.id, label: state.label };
}

export async function listActiveBounties(
  viewerId: string,
): Promise<MarketBounty[]> {
  await expireDueBounties();
  const { rows } = await pool.query<BountyRow>(
    `SELECT mb.*, uf.nick AS poster_nick
     FROM market_bounties mb
     LEFT JOIN userfaces_profiles uf ON uf.account_id = mb.poster_account_id
     JOIN accounts poster ON poster.id = mb.poster_account_id
       AND poster.anonymized_at IS NULL
     WHERE mb.status = 'active'
       AND mb.expires_at > now()
       AND NOT (
         mb.subject_kind = 'player'
         AND EXISTS (
           SELECT 1 FROM accounts subj
           WHERE subj.id::text = mb.subject_id
             AND subj.anonymized_at IS NOT NULL
         )
       )
     ORDER BY mb.created_at DESC`,
  );

  const ownedBySubject = new Map<string, number>();
  for (const row of rows) {
    const key = `${row.subject_kind}:${row.subject_id}`;
    if (ownedBySubject.has(key)) continue;
    const qty = await sumUsableScamQtyOnSubject(
      viewerId,
      row.subject_kind,
      row.subject_id,
    );
    ownedBySubject.set(key, qty);
  }

  return rows.map((row) =>
    bountyToView(
      row,
      viewerId,
      ownedBySubject.get(`${row.subject_kind}:${row.subject_id}`) ?? 0,
    ),
  );
}

export async function createMarketBounty(
  accountId: string,
  subjectKind: MarketBountySubjectKind,
  subjectId: string,
  qty: number,
  price: number,
): Promise<MarketBounty> {
  await requireMarketInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  if (!Number.isInteger(price) || price < 0) {
    throw Object.assign(new Error("Price must be a non-negative integer"), {
      statusCode: 400,
    });
  }
  const dataQty = Math.max(0, Math.floor(qty));
  if (!Number.isInteger(dataQty) || dataQty <= 0) {
    throw Object.assign(new Error("Quantity must be a positive integer"), {
      statusCode: 400,
    });
  }

  const subject = await resolveBountySubject(subjectKind, subjectId);
  const escrow = bigBlackMarketBuyerTotal(price);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueBounties(client);

    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );

    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        -escrow,
        "bounty_escrow",
        `BigBlackMarket bounty · ${subject.label} ×${formatMoney(dataQty)}` +
          (bigBlackMarketFee(price) > 0
            ? ` (+${formatMoney(bigBlackMarketFee(price))} fee)`
            : ""),
      );
    }

    const { rows } = await client.query<BountyRow>(
      `INSERT INTO market_bounties (
         poster_account_id, subject_kind, subject_id, subject_label,
         data_qty, price, escrow_amount, expires_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         now() + ($8::text || ' days')::interval
       )
       RETURNING *,
         (SELECT nick FROM userfaces_profiles WHERE account_id = $1) AS poster_nick`,
      [
        accountId,
        subjectKind,
        subject.id,
        subject.label,
        dataQty,
        price,
        escrow,
        String(MARKET_LISTING_TTL_DAYS),
      ],
    );

    await client.query("COMMIT");
    return bountyToView(rows[0]!, accountId, 0);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function cancelMarketBounty(
  accountId: string,
  bountyId: string,
): Promise<{ ok: true }> {
  await requireMarketInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueBounties(client);

    const { rows } = await client.query<{
      id: string;
      poster_account_id: string;
      status: string;
      escrow_amount: string;
      subject_label: string;
      data_qty: number;
    }>(
      `SELECT id, poster_account_id, status, escrow_amount::text,
              subject_label, data_qty
       FROM market_bounties
       WHERE id = $1
       FOR UPDATE`,
      [bountyId],
    );
    const row = rows[0];
    if (!row) {
      throw Object.assign(new Error("Bounty not found"), { statusCode: 404 });
    }
    if (row.poster_account_id !== accountId) {
      throw Object.assign(new Error("Not your bounty"), { statusCode: 403 });
    }
    if (row.status !== "active") {
      throw Object.assign(new Error("Bounty is no longer active"), {
        statusCode: 409,
      });
    }

    await client.query(
      `UPDATE market_bounties SET status = 'cancelled' WHERE id = $1`,
      [bountyId],
    );

    const escrow = Number(row.escrow_amount);
    if (escrow > 0) {
      await applyMoneyDelta(
        client,
        accountId,
        escrow,
        "bounty_refund",
        `BigBlackMarket bounty cancelled · ${row.subject_label} ×${formatMoney(Number(row.data_qty))}`,
      );
    }

    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Fill an active bounty: filler must hold exact-or-more usable non-listed data.
 * Transfers data to poster (needs free Disk), pays seller payout, closes bounty.
 */
export async function fillMarketBounty(
  fillerId: string,
  bountyId: string,
  infectedPacketId?: string,
): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  qty: number;
  packetId: string;
}> {
  await requireMarketInstalled(fillerId);
  await assertAccountNotPoliceLocked(fillerId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await expireDueBounties(client);

    const { rows: bountyRows } = await client.query<{
      id: string;
      poster_account_id: string;
      subject_kind: MarketBountySubjectKind;
      subject_id: string;
      subject_label: string;
      data_qty: number;
      price: string;
      escrow_amount: string;
      status: string;
      expires_at: Date;
    }>(
      `SELECT *
       FROM market_bounties
       WHERE id = $1
       FOR UPDATE`,
      [bountyId],
    );
    const bounty = bountyRows[0];
    if (!bounty) {
      throw Object.assign(new Error("Bounty not found"), { statusCode: 404 });
    }
    if (
      bounty.status !== "active" ||
      bounty.expires_at.getTime() <= Date.now()
    ) {
      if (bounty.status === "active") {
        // Should have been caught by expireDueBounties; force close + refund.
        await client.query(
          `UPDATE market_bounties SET status = 'expired' WHERE id = $1`,
          [bountyId],
        );
        const escrow = Number(bounty.escrow_amount);
        if (escrow > 0) {
          await applyMoneyDelta(
            client,
            bounty.poster_account_id,
            escrow,
            "bounty_refund",
            `BigBlackMarket bounty expired · ${bounty.subject_label} ×${formatMoney(Number(bounty.data_qty))}`,
          );
        }
      }
      throw Object.assign(new Error("Bounty is no longer available"), {
        statusCode: 409,
        code: "BOUNTY_GONE",
      });
    }
    if (bounty.poster_account_id === fillerId) {
      throw Object.assign(new Error("Cannot fill your own bounty"), {
        statusCode: 400,
      });
    }
    const { rows: posterRows } = await client.query<{
      anonymized_at: Date | null;
    }>(`SELECT anonymized_at FROM accounts WHERE id = $1`, [
      bounty.poster_account_id,
    ]);
    if (!posterRows[0] || posterRows[0].anonymized_at) {
      throw Object.assign(new Error("Bounty is no longer available"), {
        statusCode: 409,
        code: "BOUNTY_GONE",
      });
    }

    const price = Number(bounty.price);
    const qty = bounty.data_qty;
    const sellerPayout = bigBlackMarketSellerPayout(price);
    const sideFee = bigBlackMarketFee(price);

    const first =
      fillerId < bounty.poster_account_id
        ? fillerId
        : bounty.poster_account_id;
    const second =
      fillerId < bounty.poster_account_id
        ? bounty.poster_account_id
        : fillerId;
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [first],
    );
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [second],
    );

    const posterMem = await lockMemoryRow(client, bounty.poster_account_id);
    assertMemoryNotFull(posterMem, "buyData");
    const free = posterMem.memory_cap - posterMem.memory_used;
    if (free < qty) {
      throw Object.assign(
        new Error(
          `Poster does not have enough Disk space. Need ${formatMoney(qty)} free, have ${formatMoney(free)}`,
        ),
        { statusCode: 409, code: "MEMORY_FULL", action: "fillBounty" },
      );
    }

    await assertDataGroupUnlocked(
      fillerId,
      bounty.subject_kind,
      bounty.subject_id,
      client,
      infectedPacketId,
    );
    const packets = await lockUsableScamPacketsOnSubject(
      client,
      fillerId,
      bounty.subject_kind,
      bounty.subject_id,
    );
    const chosen = infectedPacketId
      ? packets.filter(
          (packet) =>
            packet.id === infectedPacketId &&
            packet.infection_active &&
            packet.qty === qty,
        )
      : packets.filter((packet) => !packet.infection_active);
    if (infectedPacketId && chosen.length === 0) {
      throw Object.assign(
        new Error("Choose an infected data group with the quantity required by this bounty"),
        { statusCode: 400 },
      );
    }
    const available = chosen.reduce((sum: number, p: PacketRow) => sum + p.qty, 0);
    if (available < qty) {
      throw Object.assign(
        new Error(`Not enough data. Need ${formatMoney(qty)}, have ${formatMoney(available)}`),
        { statusCode: 400, code: "INSUFFICIENT_DATA" },
      );
    }
    const infection = packetInfection(chosen[0] ?? packets[0]!);

    const consumed = await consumeScamPacketsLocked(
      client,
      fillerId,
      chosen,
      qty,
    );
    if (consumed < qty) {
      throw Object.assign(
        new Error(`Not enough data. Need ${formatMoney(qty)}, have ${formatMoney(consumed)}`),
        { statusCode: 400, code: "INSUFFICIENT_DATA" },
      );
    }

    const { rows: newPacketRows } = await client.query<PacketRow>(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, $2, $3, $4, $5, 'buy', TRUE, TRUE)
       RETURNING *`,
      [
        bounty.poster_account_id,
        bounty.subject_kind,
        bounty.subject_id,
        bounty.subject_label,
        qty,
      ],
    );
    const newPacket = newPacketRows[0]!;

    await client.query(
      `UPDATE player_state
       SET memory_used = memory_used + $2,
           updated_at = now()
       WHERE account_id = $1`,
      [bounty.poster_account_id, qty],
    );

    if (infection) {
      await infectRecipientFromObject(
        client,
        bounty.poster_account_id,
        infection,
      );
    }

    let balanceAfter = 0;
    if (sellerPayout > 0) {
      const credit = await applyMoneyDelta(
        client,
        fillerId,
        sellerPayout,
        "bounty_payout",
        `BigBlackMarket bounty · ${bounty.subject_label} ×${formatMoney(qty)}` +
          (sideFee > 0 ? ` (−${formatMoney(sideFee)} fee)` : ""),
      );
      balanceAfter = credit.balanceAfter;
    } else {
      const { rows: moneyRows } = await client.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [fillerId],
      );
      balanceAfter = Number(moneyRows[0]?.money ?? 0);
    }

    await client.query(
      `UPDATE market_bounties
       SET status = 'filled',
           filled_at = now(),
           filler_account_id = $2
       WHERE id = $1`,
      [bountyId, fillerId],
    );

    await client.query("COMMIT");
    return {
      ok: true,
      paid: sellerPayout,
      balanceAfter,
      qty,
      packetId: newPacket.id,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
