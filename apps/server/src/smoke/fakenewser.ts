/**
 * FakeNewser smoke: Store price, unlock gate, H4CK no longer starts nation-only jobs.
 */
import "dotenv/config";
import {
  FAKENEWSER_PRICE,
  STORE_CATALOG,
  stateWorldTargetId,
} from "@h4ck/shared";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { pool } from "../db/pool.js";
import { createSessionToken, hashPassword, hashToken } from "../auth/crypto.js";
import { COOKIE_NAME } from "../auth/session.js";
import { config } from "../config.js";
import { getStoreStatus, installStoreApp } from "../economy/store.js";
import { h4ckRoutes } from "../routes/h4ck.js";
import { fakeNewserRoutes } from "../routes/fakenewser.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(email: string): Promise<string> {
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [id]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await markGamberoTutorialDone(id);
  return id;
}

async function sessionCookie(accountId: string): Promise<string> {
  const token = createSessionToken();
  const expiresAt = new Date(
    Date.now() + config.sessionTtlSeconds * 1000,
  ).toISOString();
  await pool.query(
    `INSERT INTO sessions (account_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [accountId, hashToken(token), expiresAt],
  );
  return `${COOKIE_NAME}=${token}`;
}

async function main() {
  assert(FAKENEWSER_PRICE === 5_000_000, "FakeNewser price constant");
  assert(
    STORE_CATALOG.fakenewser.price === 5_000_000,
    "Store catalog FakeNewser price",
  );
  assert(STORE_CATALOG.fakenewser.free === false, "FakeNewser is paid");

  const stamp = Date.now();
  const accountId = await makeAccount(`smoke-fakenewser-${stamp}@example.com`);
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [accountId, FAKENEWSER_PRICE + 1_000],
  );
  await installStoreApp(accountId, "h4ck");

  const storeBefore = await getStoreStatus(accountId);
  const listing = storeBefore.catalog.find(
    (row) => row.listing.id === "fakenewser",
  );
  assert(listing, "FakeNewser listed in Store");
  assert(listing!.listing.price === 5_000_000, "Store listing price 5000000");
  assert(listing!.installed === false, "FakeNewser not preinstalled");

  const cookieHeader = await sessionCookie(accountId);
  const app = Fastify({ logger: false });
  await app.register(cookie, { secret: config.sessionSecret });
  await app.register(h4ckRoutes);
  await app.register(fakeNewserRoutes);
  await app.ready();

  const nationId = stateWorldTargetId("golia");

  try {
    const locked = await app.inject({
      method: "GET",
      url: "/api/fakenewser",
      headers: { cookie: cookieHeader },
    });
    assert(
      locked.statusCode === 403,
      `FakeNewser blocked without unlock (got ${locked.statusCode})`,
    );

    const lockedStart = await app.inject({
      method: "POST",
      url: "/api/fakenewser/start",
      headers: { cookie: cookieHeader },
      payload: {
        hackType: "disinfo",
        targetId: nationId,
        sectorId: "defense",
        direction: "up",
      },
    });
    assert(
      lockedStart.statusCode === 403,
      `FakeNewser start blocked without unlock (got ${lockedStart.statusCode})`,
    );

    const h4ckDisinfo = await app.inject({
      method: "POST",
      url: "/api/h4ck/start",
      headers: { cookie: cookieHeader },
      payload: {
        hackType: "disinfo",
        targetId: nationId,
        targetKind: "state",
        sectorId: "defense",
        direction: "up",
      },
    });
    assert(
      h4ckDisinfo.statusCode === 400,
      `H4CK refuses Disinfo (got ${h4ckDisinfo.statusCode} ${h4ckDisinfo.body})`,
    );

    const h4ckBlock = await app.inject({
      method: "POST",
      url: "/api/h4ck/start",
      headers: { cookie: cookieHeader },
      payload: {
        hackType: "block_services",
        targetId: nationId,
        targetKind: "state",
      },
    });
    assert(
      h4ckBlock.statusCode === 400,
      `H4CK refuses Block Services (got ${h4ckBlock.statusCode})`,
    );

    const h4ckElectoral = await app.inject({
      method: "POST",
      url: "/api/h4ck/start",
      headers: { cookie: cookieHeader },
      payload: {
        hackType: "electoral_interference",
        targetId: nationId,
        targetKind: "state",
      },
    });
    assert(
      h4ckElectoral.statusCode === 400,
      `H4CK refuses Electoral Interference (got ${h4ckElectoral.statusCode})`,
    );

    const stealNation = await app.inject({
      method: "POST",
      url: "/api/h4ck/start",
      headers: { cookie: cookieHeader },
      payload: {
        hackType: "steal_data",
        targetId: nationId,
        targetKind: "state",
      },
    });
    assert(
      stealNation.statusCode === 200,
      `H4CK still starts Steal on a nation (got ${stealNation.statusCode} ${stealNation.body})`,
    );
    const stealBody = stealNation.json() as { job?: { id: string } };
    if (stealBody.job?.id) {
      await app.inject({
        method: "POST",
        url: "/api/h4ck/cancel",
        headers: { cookie: cookieHeader },
        payload: { jobId: stealBody.job.id },
      });
    }

    const storeBeforeBuy = await getStoreStatus(accountId);
    const bought = await installStoreApp(accountId, "fakenewser");
    assert(bought.paid === 5_000_000, `FakeNewser paid ${bought.paid}`);
    const storeAfter = await getStoreStatus(accountId);
    const installed = storeAfter.catalog.find(
      (row) => row.listing.id === "fakenewser",
    );
    assert(installed?.installed === true, "FakeNewser installed after buy");
    assert(
      storeAfter.money === storeBeforeBuy.money - 5_000_000,
      `wallet drops by FakeNewser 5000000 (before ${storeBeforeBuy.money}, got ${storeAfter.money})`,
    );

    const status = await app.inject({
      method: "GET",
      url: "/api/fakenewser",
      headers: { cookie: cookieHeader },
    });
    assert(status.statusCode === 200, "FakeNewser status after unlock");
    const statusBody = status.json() as {
      nations?: Array<{ id: string }>;
    };
    assert(
      (statusBody.nations ?? []).some((row) => row.id === nationId),
      "FakeNewser lists nations",
    );

    const start = await app.inject({
      method: "POST",
      url: "/api/fakenewser/start",
      headers: { cookie: cookieHeader },
      payload: {
        hackType: "disinfo",
        targetId: nationId,
        sectorId: "defense",
        direction: "up",
      },
    });
    assert(
      start.statusCode === 200,
      `FakeNewser starts Disinfo (got ${start.statusCode} ${start.body})`,
    );
    const startBody = start.json() as { job?: { id: string; hackType: string } };
    assert(startBody.job?.hackType === "disinfo", "Disinfo job type");
    if (startBody.job?.id) {
      const cancel = await app.inject({
        method: "POST",
        url: "/api/fakenewser/cancel",
        headers: { cookie: cookieHeader },
        payload: { jobId: startBody.job.id },
      });
      assert(cancel.statusCode === 200, "FakeNewser cancel");
    }
  } finally {
    await app.close();
    await pool.query(`DELETE FROM accounts WHERE id = $1`, [accountId]);
  }

  console.log("SMOKE OK: fakenewser store / lock / h4ck refuse / start");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
