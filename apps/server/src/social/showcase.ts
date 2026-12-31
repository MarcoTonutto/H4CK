/**
 * UserFaces showcase: items leave inventory, stay locked, and appear as photos.
 * Sale, Mail, virus, theft, and trades cannot touch them.
 * Police can still seize showcased data that is not in Backup.
 */
import {
  VANITY_SPECIALS_BY_ID,
  VIRUS_TYPE_NAMES,
  amarketCardLookup,
  dataGroupLockKey,
  resolvePlayerAvatarUrl,
  type VirusTypeId,
  type ShowcaseFeedPostView,
  type ShowcaseInventoryChoice,
  type ShowcaseItemKind,
  type ShowcaseItemView,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { SocialError } from "./errors.js";
import { cleanCardAvailable } from "../economy/infectedObjects.js";
import { isItemLocked } from "../economy/itemLock.js";

interface ShowcaseRow {
  id: string;
  account_id: string;
  item_kind: ShowcaseItemKind;
  item_key: string;
  payload: Record<string, unknown>;
  created_at: Date;
}

function viewFromRow(row: ShowcaseRow): ShowcaseItemView {
  const payload = row.payload ?? {};
  const name = String(payload.name ?? row.item_key);
  return {
    id: row.id,
    kind: row.item_kind,
    name,
    imagePath:
      typeof payload.imagePath === "string" ? payload.imagePath : undefined,
    media:
      payload.media === "3d" || payload.media === "2d"
        ? payload.media
        : undefined,
    assetPath:
      typeof payload.assetPath === "string" ? payload.assetPath : undefined,
    rarity: typeof payload.rarity === "string" ? payload.rarity : undefined,
    locked: true,
  };
}

export async function listShowcase(
  accountId: string,
): Promise<ShowcaseItemView[]> {
  const { rows } = await pool.query<ShowcaseRow>(
    `SELECT * FROM userfaces_showcase
     WHERE account_id = $1
     ORDER BY created_at DESC`,
    [accountId],
  );
  return rows.map(viewFromRow);
}

export async function listShowcaseChoices(
  accountId: string,
): Promise<ShowcaseInventoryChoice[]> {
  const out: ShowcaseInventoryChoice[] = [];
  const packets = await pool.query<{
    subject_kind: string;
    subject_id: string;
    subject_label: string;
    infected: boolean;
    packet_id: string;
  }>(
    `SELECT subject_kind, subject_id, subject_label,
            (infection_active AND infection_camouflager_account_id = owner_account_id) AS infected,
            id AS packet_id
     FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE
       AND showcased = FALSE
       AND reserved_by_job_id IS NULL
     ORDER BY obtained_at DESC`,
    [accountId],
  );
  const seen = new Set<string>();
  for (const row of packets.rows) {
    const key = dataGroupLockKey({
      infected: row.infected,
      packetId: row.packet_id,
      subjectKind: row.subject_kind,
      subjectId: row.subject_id,
    });
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      kind: "data",
      key,
      name: row.infected
        ? `${row.subject_label} infected data`
        : `${row.subject_label} data`,
      infected: row.infected,
    });
  }

  const cards = await pool.query<{ card_id: string; qty: number; listed_qty: number }>(
    `SELECT card_id, qty, listed_qty FROM amarket_holdings
     WHERE account_id = $1 AND qty > listed_qty`,
    [accountId],
  );
  for (const row of cards.rows) {
    const def = amarketCardLookup(row.card_id);
    if (!def) continue;
    out.push({
      kind: "card",
      key: row.card_id,
      name: def.name,
      imagePath: def.imagePath,
    });
  }

  const infected = await pool.query<{ id: string; card_id: string }>(
    `SELECT id, card_id FROM infected_card_groups
     WHERE account_id = $1 AND listing_id IS NULL`,
    [accountId],
  );
  for (const row of infected.rows) {
    const def = amarketCardLookup(row.card_id);
    out.push({
      kind: "card",
      key: `infected:${row.id}`,
      name: `${def?.name ?? row.card_id} infected`,
      imagePath: def?.imagePath,
      infected: true,
    });
  }

  const viruses = await pool.query<{ id: string; virus_type: string }>(
    `SELECT id, virus_type FROM viruses
     WHERE owner_account_id = $1 AND status IN ('ready', 'camouflaged')`,
    [accountId],
  );
  for (const row of viruses.rows) {
    out.push({
      kind: "virus",
      key: row.id,
      name: VIRUS_TYPE_NAMES[row.virus_type as VirusTypeId] ?? row.virus_type,
    });
  }

  const packs = await pool.query<{ id: string; pack_kind: string }>(
    `SELECT id, pack_kind FROM inventory_packs
     WHERE account_id = $1 AND status = 'held'`,
    [accountId],
  );
  for (const row of packs.rows) {
    out.push({
      kind: "pack",
      key: row.id,
      name: row.pack_kind === "premium" ? "Premium Pack" : "Standard Pack",
    });
  }

  const parts = await pool.query<{
    id: string;
    component_kind: string;
    component_level: number;
  }>(
    `SELECT id, component_kind, component_level FROM inventory_components
     WHERE account_id = $1 AND status = 'held'`,
    [accountId],
  );
  for (const row of parts.rows) {
    out.push({
      kind: "component",
      key: row.id,
      name: `${row.component_kind} level ${row.component_level}`,
    });
  }

  const specials = await pool.query<{ id: string; special_id: string }>(
    `SELECT id, special_id FROM inventory_specials
     WHERE account_id = $1 AND status = 'held'`,
    [accountId],
  );
  for (const row of specials.rows) {
    const def = VANITY_SPECIALS_BY_ID.get(row.special_id);
    out.push({
      kind: "special",
      key: row.id,
      name: def?.name ?? row.special_id,
      imagePath: def?.previewPath,
    });
  }
  return out;
}

async function lockItem(
  client: PoolClient,
  accountId: string,
  kind: ShowcaseItemKind,
  key: string,
): Promise<void> {
  await client.query(
    `INSERT INTO inventory_item_locks (account_id, item_kind, item_key)
     VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING`,
    [accountId, kind, key],
  );
}

export async function addToShowcase(
  accountId: string,
  kind: ShowcaseItemKind,
  key: string,
): Promise<ShowcaseItemView> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    if (kind !== "card") {
      const lockKind = kind === "data" ? "data" : kind;
      if (await isItemLocked(accountId, lockKind, key, client)) {
        throw new SocialError("That item is locked", 400, "SHOWCASE");
      }
    } else {
      let cardId = key;
      if (key.startsWith("infected:")) {
        const group = await client.query<{ card_id: string }>(
          `SELECT card_id FROM infected_card_groups
           WHERE id = $1 AND account_id = $2`,
          [key.slice("infected:".length), accountId],
        );
        cardId = group.rows[0]?.card_id ?? key;
      }
      if (await isItemLocked(accountId, "card", cardId, client)) {
        throw new SocialError("That item is locked", 400, "SHOWCASE");
      }
    }
    const payload = await takeFromInventory(client, accountId, kind, key);
    if (kind !== "card") {
      await lockItem(client, accountId, kind === "data" ? "data" : kind, key);
    }
    const inserted = await client.query<ShowcaseRow>(
      `INSERT INTO userfaces_showcase (account_id, item_kind, item_key, payload)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING *`,
      [accountId, kind, key, JSON.stringify(payload)],
    );
    const row = inserted.rows[0]!;
    await client.query(
      `INSERT INTO userfaces_showcase_posts
         (account_id, showcase_id, item_kind, item_name, item_image, item_rarity)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        accountId,
        row.id,
        kind,
        String(payload.name ?? key),
        typeof payload.imagePath === "string" ? payload.imagePath : null,
        typeof payload.rarity === "string" ? payload.rarity : null,
      ],
    );
    await client.query("COMMIT");
    return viewFromRow(row);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function takeFromInventory(
  client: PoolClient,
  accountId: string,
  kind: ShowcaseItemKind,
  key: string,
): Promise<Record<string, unknown>> {
  if (kind === "data") {
    const infected = key.startsWith("infected:");
    const packetId = infected ? key.slice("infected:".length) : null;
    const [subjectKind, subjectId] = infected ? ["", ""] : key.split(":");
    const { rows } = infected
      ? await client.query<{ id: string; subject_label: string }>(
          `UPDATE data_packets SET showcased = TRUE
           WHERE id = $1 AND owner_account_id = $2
             AND still_occupies_memory = TRUE AND showcased = FALSE
           RETURNING id, subject_label`,
          [packetId, accountId],
        )
      : await client.query<{ id: string; subject_label: string }>(
          `UPDATE data_packets SET showcased = TRUE
           WHERE owner_account_id = $1
             AND subject_kind = $2 AND subject_id = $3
             AND still_occupies_memory = TRUE AND showcased = FALSE
             AND NOT (infection_active AND infection_camouflager_account_id = $1)
           RETURNING id, subject_label`,
          [accountId, subjectKind, subjectId],
        );
    if (rows.length === 0) {
      throw new SocialError("That data is not free to showcase", 400, "SHOWCASE");
    }
    return {
      name: `${rows[0]!.subject_label} data`,
      packetIds: rows.map((r) => r.id),
    };
  }
  if (kind === "card") {
    if (key.startsWith("infected:")) {
      const groupId = key.slice("infected:".length);
      const { rows } = await client.query<{
        id: string;
        card_id: string;
        qty: number;
        virus_id: string | null;
        creator_account_id: string;
        camouflager_account_id: string;
        virus_type: string;
      }>(
        `DELETE FROM infected_card_groups
         WHERE id = $1 AND account_id = $2 AND listing_id IS NULL
         RETURNING id, card_id, qty, virus_id, creator_account_id,
                   camouflager_account_id, virus_type`,
        [groupId, accountId],
      );
      const group = rows[0];
      if (!group) {
        throw new SocialError("That card is not free to showcase", 400, "SHOWCASE");
      }
      await client.query(
        `UPDATE amarket_holdings SET qty = qty - 1
         WHERE account_id = $1 AND card_id = $2 AND qty > 0`,
        [accountId, group.card_id],
      );
      const def = amarketCardLookup(group.card_id);
      return {
        name: `${def?.name ?? group.card_id} infected`,
        imagePath: def?.imagePath,
        rarity: def?.rarity,
        cardId: group.card_id,
        infectedGroup: group,
      };
    }
    const { rows } = await client.query<{ qty: number; listed_qty: number }>(
      `SELECT qty, listed_qty FROM amarket_holdings
       WHERE account_id = $1 AND card_id = $2 FOR UPDATE`,
      [accountId, key],
    );
    const hold = rows[0];
    const free = hold
      ? await cleanCardAvailable(
          client,
          accountId,
          key,
          hold.qty,
          hold.listed_qty,
        )
      : 0;
    if (!hold || free < 1) {
      throw new SocialError("That card is not free to showcase", 400, "SHOWCASE");
    }
    await client.query(
      `UPDATE amarket_holdings SET qty = qty - 1
       WHERE account_id = $1 AND card_id = $2`,
      [accountId, key],
    );
    const def = amarketCardLookup(key);
    return {
      name: def?.name ?? key,
      imagePath: def?.imagePath,
      rarity: def?.rarity,
      cardId: key,
    };
  }
  if (kind === "virus") {
    const { rows } = await client.query<{ id: string; virus_type: string }>(
      `UPDATE viruses SET status = 'showcased'
       WHERE id = $1 AND owner_account_id = $2 AND status IN ('ready', 'camouflaged')
       RETURNING id, virus_type`,
      [key, accountId],
    );
    if (!rows[0]) {
      throw new SocialError("That virus is not free to showcase", 400, "SHOWCASE");
    }
    return {
      name:
        VIRUS_TYPE_NAMES[rows[0].virus_type as VirusTypeId] ?? rows[0].virus_type,
      virusId: rows[0].id,
    };
  }
  if (kind === "pack") {
    const { rows } = await client.query<{ id: string; pack_kind: string }>(
      `UPDATE inventory_packs SET status = 'showcased'
       WHERE id = $1 AND account_id = $2 AND status = 'held'
       RETURNING id, pack_kind`,
      [key, accountId],
    );
    if (!rows[0]) {
      throw new SocialError("That pack is not free to showcase", 400, "SHOWCASE");
    }
    return {
      name: rows[0].pack_kind === "premium" ? "Premium Pack" : "Standard Pack",
    };
  }
  if (kind === "component") {
    const { rows } = await client.query<{
      id: string;
      component_kind: string;
      component_level: number;
    }>(
      `UPDATE inventory_components SET status = 'showcased'
       WHERE id = $1 AND account_id = $2 AND status = 'held'
       RETURNING id, component_kind, component_level`,
      [key, accountId],
    );
    if (!rows[0]) {
      throw new SocialError("That part is not free to showcase", 400, "SHOWCASE");
    }
    return {
      name: `${rows[0].component_kind} level ${rows[0].component_level}`,
    };
  }
  const { rows } = await client.query<{ id: string; special_id: string }>(
    `UPDATE inventory_specials SET status = 'showcased'
     WHERE id = $1 AND account_id = $2 AND status = 'held'
     RETURNING id, special_id`,
    [key, accountId],
  );
  if (!rows[0]) {
    throw new SocialError("That item is not free to showcase", 400, "SHOWCASE");
  }
  const def = VANITY_SPECIALS_BY_ID.get(rows[0].special_id);
  return {
    name: def?.name ?? rows[0].special_id,
    imagePath: def?.previewPath,
    media: def?.media,
    assetPath: def?.assetPath,
  };
}

export async function removeFromShowcase(
  accountId: string,
  showcaseId: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<ShowcaseRow>(
      `SELECT * FROM userfaces_showcase
       WHERE id = $1 AND account_id = $2
       FOR UPDATE`,
      [showcaseId, accountId],
    );
    const row = rows[0];
    if (!row) throw new SocialError("Showcase item not found", 404, "SHOWCASE");
    await restoreToInventory(client, accountId, row);
    const lockKey =
      row.item_kind === "card"
        ? String(row.payload.cardId ?? row.item_key)
        : row.item_key;
    await client.query(
      `DELETE FROM inventory_item_locks
       WHERE account_id = $1 AND item_kind = $2 AND item_key = $3`,
      [accountId, row.item_kind, lockKey],
    );
    await client.query(`DELETE FROM userfaces_showcase WHERE id = $1`, [row.id]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function restoreToInventory(
  client: PoolClient,
  accountId: string,
  row: ShowcaseRow,
): Promise<void> {
  const payload = row.payload ?? {};
  if (row.item_kind === "data") {
    const ids = Array.isArray(payload.packetIds)
      ? (payload.packetIds as string[])
      : [];
    if (ids.length > 0) {
      await client.query(
        `UPDATE data_packets SET showcased = FALSE
         WHERE owner_account_id = $1 AND id = ANY($2::uuid[])`,
        [accountId, ids],
      );
    }
    return;
  }
  if (row.item_kind === "card") {
    const cardId = String(payload.cardId ?? row.item_key);
    await client.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
       VALUES ($1, $2, 1, 0)
       ON CONFLICT (account_id, card_id)
       DO UPDATE SET qty = amarket_holdings.qty + 1`,
      [accountId, cardId],
    );
    const infected = payload.infectedGroup as
      | {
          id: string;
          card_id: string;
          qty: number;
          virus_id: string | null;
          creator_account_id: string;
          camouflager_account_id: string;
          virus_type: string;
        }
      | undefined;
    if (infected) {
      await client.query(
        `INSERT INTO infected_card_groups (
           id, account_id, card_id, qty, virus_id,
           creator_account_id, camouflager_account_id, virus_type
         ) VALUES ($1, $2, $3, 1, $4, $5, $6, $7)
         ON CONFLICT DO NOTHING`,
        [
          infected.id,
          accountId,
          infected.card_id,
          infected.virus_id,
          infected.creator_account_id,
          infected.camouflager_account_id,
          infected.virus_type,
        ],
      );
    }
    return;
  }
  if (row.item_kind === "virus") {
    await client.query(
      `UPDATE viruses SET status = CASE
         WHEN camouflaged_at IS NOT NULL THEN 'camouflaged' ELSE 'ready' END
       WHERE id = $1 AND owner_account_id = $2 AND status = 'showcased'`,
      [row.item_key, accountId],
    );
    return;
  }
  if (row.item_kind === "pack") {
    await client.query(
      `UPDATE inventory_packs SET status = 'held'
       WHERE id = $1 AND account_id = $2 AND status = 'showcased'`,
      [row.item_key, accountId],
    );
    return;
  }
  if (row.item_kind === "component") {
    await client.query(
      `UPDATE inventory_components SET status = 'held'
       WHERE id = $1 AND account_id = $2 AND status = 'showcased'`,
      [row.item_key, accountId],
    );
    return;
  }
  await client.query(
    `UPDATE inventory_specials SET status = 'held'
     WHERE id = $1 AND account_id = $2 AND status = 'showcased'`,
    [row.item_key, accountId],
  );
}

export async function dropShowcasedDataAfterRaid(
  client: PoolClient,
  accountId: string,
  seizedIds: string[],
): Promise<void> {
  if (seizedIds.length === 0) return;
  const { rows } = await client.query<ShowcaseRow>(
    `SELECT * FROM userfaces_showcase
     WHERE account_id = $1 AND item_kind = 'data'`,
    [accountId],
  );
  const seized = new Set(seizedIds);
  for (const row of rows) {
    const ids = Array.isArray(row.payload.packetIds)
      ? (row.payload.packetIds as string[])
      : [];
    const remain = ids.filter((id) => !seized.has(id));
    if (remain.length === ids.length) continue;
    if (remain.length === 0) {
      await client.query(`DELETE FROM userfaces_showcase WHERE id = $1`, [
        row.id,
      ]);
      await client.query(
        `DELETE FROM inventory_item_locks
         WHERE account_id = $1 AND item_kind = 'data' AND item_key = $2`,
        [accountId, row.item_key],
      );
    } else {
      await client.query(
        `UPDATE userfaces_showcase SET payload = $2::jsonb WHERE id = $1`,
        [row.id, JSON.stringify({ ...row.payload, packetIds: remain })],
      );
    }
  }
}

export async function listShowcaseFeed(
  viewerId: string,
): Promise<ShowcaseFeedPostView[]> {
  const { rows } = await pool.query<{
    id: string;
    account_id: string;
    nick: string;
    avatar_id: string | null;
    item_kind: ShowcaseItemKind;
    item_name: string;
    item_image: string | null;
    item_rarity: string | null;
    created_at: Date;
    heart_count: string;
    hearted: boolean;
    showcase_id: string | null;
  }>(
    `SELECT p.id, p.account_id, uf.nick, uf.avatar_id, p.item_kind, p.item_name,
            p.item_image, p.item_rarity, p.created_at, p.showcase_id,
            (SELECT COUNT(*)::text FROM userfaces_showcase_hearts h WHERE h.post_id = p.id) AS heart_count,
            EXISTS (
              SELECT 1 FROM userfaces_showcase_hearts h
              WHERE h.post_id = p.id AND h.account_id = $1
            ) AS hearted
     FROM userfaces_showcase_posts p
     JOIN userfaces_profiles uf ON uf.account_id = p.account_id
     JOIN accounts a ON a.id = p.account_id AND a.anonymized_at IS NULL
     ORDER BY p.created_at DESC
     LIMIT 50`,
    [viewerId],
  );
  return rows.map((row) => ({
    id: row.id,
    accountId: row.account_id,
    nick: row.nick,
    avatarUrl: resolvePlayerAvatarUrl(row.nick, row.avatar_id),
    item: {
      id: row.showcase_id ?? row.id,
      kind: row.item_kind,
      name: row.item_name,
      imagePath: row.item_image ?? undefined,
      rarity: row.item_rarity ?? undefined,
      locked: true,
    },
    heartCount: Number(row.heart_count),
    heartedByViewer: row.hearted,
    createdAt: row.created_at.toISOString(),
  }));
}

export async function toggleShowcaseHeart(
  accountId: string,
  postId: string,
): Promise<{ hearted: boolean; heartCount: number }> {
  const existing = await pool.query(
    `SELECT 1 FROM userfaces_showcase_hearts
     WHERE post_id = $1 AND account_id = $2`,
    [postId, accountId],
  );
  if (existing.rows.length > 0) {
    await pool.query(
      `SELECT 1 FROM userfaces_showcase_posts WHERE id = $1`,
      [postId],
    );
    await pool.query(
      `DELETE FROM userfaces_showcase_hearts
       WHERE post_id = $1 AND account_id = $2`,
      [postId, accountId],
    );
  } else {
    const post = await pool.query(
      `SELECT 1 FROM userfaces_showcase_posts WHERE id = $1`,
      [postId],
    );
    if (post.rows.length === 0) {
      throw new SocialError("Post not found", 404, "SHOWCASE");
    }
    await pool.query(
      `INSERT INTO userfaces_showcase_hearts (post_id, account_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [postId, accountId],
    );
  }
  const count = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM userfaces_showcase_hearts WHERE post_id = $1`,
    [postId],
  );
  return {
    hearted: existing.rows.length === 0,
    heartCount: Number(count.rows[0]?.n ?? 0),
  };
}
