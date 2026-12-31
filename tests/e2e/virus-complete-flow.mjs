/**
 * Mobile browser test of the complete virus flow, using local test accounts.
 * Requires the local API and web app. Run from the repository root:
 *   node tests/e2e/virus-complete-flow.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import pg from "pg";

const BASE = "http://localhost:5173";
const ROOT = new URL("../..", import.meta.url).pathname;
const OUT = process.env.VIRUS_TEST_OUTPUT || "/tmp/virus-browser-evidence";
const RECORD = process.env.VIRUS_TEST_RECORD === "1";
fs.mkdirSync(OUT, { recursive: true });

execFileSync("npx", ["tsx", "src/smoke/virus-browser-fixture.ts"], {
  cwd: path.join(ROOT, "apps/server"),
  stdio: "inherit",
});
const accounts = JSON.parse(
  fs.readFileSync("/tmp/virus-browser-accounts.json", "utf8"),
);
const db = new pg.Pool({
  connectionString: "postgres://h4ck:h4ck@localhost:5432/h4ck",
});
const sql = async (text, values = []) => (await db.query(text, values)).rows;

const executablePath = fs.existsSync("/usr/local/bin/chrome")
  ? "/usr/local/bin/chrome"
  : undefined;
const browser = await chromium.launch({ headless: true, executablePath });
const pages = {};
const results = [];

async function dismiss(page) {
  await page.addLocatorHandler(
    page.getByRole("button", { name: "Dismiss notification" }).first(),
    async (locator) => {
      await locator.click({ force: true });
    },
    { noWaitAfter: true },
  );
}

async function open(who, app) {
  const page = pages[who];
  await page.goto(BASE);
  await page.getByRole("button", { name: `Open ${app}`, exact: true }).click();
  if (app === "Virus") {
    await page.getByRole("tab", { name: "Camouflage" }).waitFor();
  } else {
    await page.getByRole("tab", { name: "Inventory" }).waitFor();
  }
  return page;
}

async function inventory(who, filter, item) {
  const page = await open(who, "BigBlackMarket");
  await page.getByRole("tab", { name: "Inventory" }).click();
  await page.getByRole("button", { name: filter, exact: true }).click();
  if (item) await page.getByRole("button", { name: item }).first().click();
  return page;
}

async function api(who, url, body) {
  const response = await fetch(`${BASE}${url}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      cookie: accounts[who].cookie,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  assert.equal(response.status, 200, `${url}: ${JSON.stringify(data)}`);
  return data;
}

async function action(page, url, run) {
  const waiting = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === url &&
      response.request().method() === "POST",
  );
  await run();
  const response = await waiting;
  await page.waitForTimeout(250);
  return { status: response.status(), body: await response.json() };
}

async function shot(who, name) {
  await pages[who].waitForTimeout(300);
  await pages[who].screenshot({ path: path.join(OUT, `${name}.png`) });
}

async function create(who, type) {
  const page = await open(who, "Virus");
  await page.getByRole("tab", { name: "Create" }).click();
  await page.getByLabel("Virus type").selectOption(type);
  await page.getByRole("button", { name: "Fill remaining" }).first().click();
  const result = await action(page, "/api/virus/craft", () =>
    page.getByRole("button", { name: "Create virus" }).click(),
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const item = result.body.crafting.find((virus) => virus.virusType === type);
  assert(item);
  await sql(
    `UPDATE viruses SET craft_ends_at = now() - interval '1 second' WHERE id = $1`,
    [item.id],
  );
  await api(who, "/api/virus");
  return item.id;
}

async function listVirus(who, name) {
  const page = await inventory(who, "Viruses", new RegExp(name));
  await page.getByLabel("Total price").fill("1000");
  const result = await action(page, "/api/virus/list-market", () =>
    page.getByRole("button", { name: "List virus" }).click(),
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
}

async function buy(who, filter, name, url, screenshot) {
  const page = await open(who, "BigBlackMarket");
  await page.getByRole("tab", { name: "Store" }).click();
  await page.getByRole("button", { name: filter, exact: true }).click();
  const tile = page
    .getByTestId("bbm-store-item")
    .filter({ has: page.locator("strong", { hasText: name }) })
    .filter({ hasNotText: "(you)" })
    .filter({ hasNotText: "50,000" })
    .filter({ hasText: filter === "Data" ? "306" : "1,020" })
    .and(page.locator(':not([data-kind="card-offer"])'))
    .first();
  await tile.waitFor();
  const text = await tile.innerText();
  if (filter !== "Viruses") {
    assert(!/virus|infected/i.test(text), `buyer sees hidden virus: ${text}`);
  }
  await tile.scrollIntoViewIfNeeded();
  if (screenshot) await shot(who, screenshot);
  const result = await action(page, url, () =>
    tile.getByRole("button", { name: "Buy", exact: true }).click(),
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result;
}

async function camouflage(who, virusId, target, screenshot) {
  const page = await open(who, "Virus");
  await page.getByRole("tab", { name: "Camouflage" }).click();
  const panel = page.locator("#virus-panel-camouflage");
  const selects = panel.locator("select");
  await selects.nth(0).selectOption(virusId);
  if (target.card) {
    await selects.nth(1).selectOption("card");
    await selects.nth(2).selectOption(target.card);
  } else {
    await selects.nth(1).selectOption("data");
    const options = await selects
      .nth(2)
      .locator("option")
      .evaluateAll((nodes) =>
        nodes.map((node) => ({ value: node.value, text: node.textContent })),
      );
    const clean = options.find((option) => option.value);
    assert(clean);
    await selects.nth(2).selectOption(clean.value);
    await panel.getByLabel("Data quantity").fill(String(target.data));
  }
  if (screenshot) await shot(who, screenshot);
  const result = await action(page, "/api/virus/camouflage", () =>
    panel.getByRole("button", { name: "Camouflage", exact: true }).click(),
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const [row] = await sql(`SELECT status FROM viruses WHERE id = $1`, [
    virusId,
  ]);
  assert.equal(row.status, "camouflaging");
  if (target.card) {
    await pages[who].getByText("Becoming a card", { exact: true }).waitFor();
  }
  await sql(
    `UPDATE viruses SET camouflage_ends_at = now() - interval '1 second' WHERE id = $1`,
    [virusId],
  );
  const status = await api(who, "/api/virus");
  assert(!status.inventory.some((virus) => virus.id === virusId));
  await open(who, "Virus");
  await page.getByRole("tab", { name: "Camouflage" }).click();
  await page.getByRole("heading", { name: "Infected objects" }).waitFor();
}

async function cardTile(who, card, infected = false) {
  const page = await inventory(who, "Cards");
  const tile = page
    .getByTestId(infected ? "inventory-infected-card" : "inventory-card")
    .filter({ has: page.locator("strong", { hasText: card }) })
    .first();
  await tile.waitFor();
  return tile;
}

async function listCard(who, card, quantity = 1, infected = true) {
  const tile = await cardTile(who, card, infected);
  await tile.getByRole("button").click();
  const page = pages[who];
  const input = page.getByLabel("Quantity", { exact: true });
  if (infected) {
    assert(await input.isDisabled(), "an infected card is sold alone");
    assert.equal(await input.inputValue(), "1");
  } else {
    await input.fill(String(quantity));
  }
  await page.getByLabel("Total price").fill("1000");
  return action(page, "/api/amarket/list", () =>
    page.getByRole("button", { name: "List card" }).click(),
  );
}

async function infections(who) {
  return sql(
    `SELECT virus_id, creator_account_id, infector_account_id
     FROM virus_infections WHERE victim_account_id = $1 AND active`,
    [accounts[who].id],
  );
}

async function money(who) {
  const [row] = await sql(
    `SELECT money FROM player_state WHERE account_id = $1`,
    [accounts[who].id],
  );
  return Number(row.money);
}

async function test(name, run) {
  try {
    await run();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.error(`FAIL ${name}`, error);
    for (const [who, page] of Object.entries(pages)) {
      try {
        await page.screenshot({
          path: `/tmp/virus-failure-${results.length}-${who}.png`,
        });
      } catch {
        /* page may be closed */
      }
    }
    throw error;
  }
}

async function openMail(who) {
  const page = pages[who];
  await page.goto(BASE);
  await page.getByRole("button", { name: "Open Mail", exact: true }).click();
  await page.getByRole("button", { name: "Compose", exact: true }).waitFor();
  return page;
}

async function seedCard(who, card, type, creator = who) {
  await sql(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 1, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = amarket_holdings.qty + 1`,
    [accounts[who].id, card],
  );
  const [virus] = await sql(
    `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
     VALUES ($1, $1, $2, 'consumed') RETURNING id`,
    [accounts[creator].id, type],
  );
  const [group] = await sql(
    `INSERT INTO infected_card_groups
       (account_id, card_id, qty, virus_id, creator_account_id,
        camouflager_account_id, virus_type)
     VALUES ($1, $2, 1, $3, $4, $1, $5) RETURNING id`,
    [accounts[who].id, card, virus.id, accounts[creator].id, type],
  );
  return { virusId: virus.id, cardId: group.id };
}

async function cardCount(who, card) {
  const [row] = await sql(
    `SELECT qty FROM amarket_holdings WHERE account_id = $1 AND card_id = $2`,
    [accounts[who].id, card],
  );
  return row?.qty ?? 0;
}

async function sendCardMail(from, to, choice, title, screenshot) {
  const page = await openMail(from);
  await page.getByRole("button", { name: "Compose", exact: true }).click();
  await page.locator("#mail-compose-to").fill(accounts[to].nick);
  await page
    .getByRole("option", { name: new RegExp(accounts[to].nick) })
    .click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Attach from inventory" }).click();
  const choiceButton = page.locator(`[data-attach-id="${choice}"]`);
  await choiceButton.click();
  if (screenshot) {
    await choiceButton.scrollIntoViewIfNeeded();
    await shot(from, screenshot);
  }
  await page.getByRole("button", { name: "Done", exact: true }).click();
  const result = await action(page, "/api/mail/send", () =>
    page.getByRole("button", { name: "Send", exact: true }).click(),
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
}

async function receiveMail(who, title, screenshot) {
  const page = await openMail(who);
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await page.getByRole("heading", { name: title, exact: true }).waitFor();
  const letter = page.locator("article").filter({
    has: page.getByRole("heading", { name: title, exact: true }),
  });
  assert(!/infected|virus/i.test(await letter.innerText()));
  if (screenshot) await shot(who, screenshot);
  const result = await action(page, "/api/mail/download", () =>
    page.getByRole("button", { name: "Download attachments" }).click(),
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert(!/infected|virus/i.test(await letter.innerText()));
}

async function openBounty(who) {
  const page = await open(who, "BigBlackMarket");
  await page.getByRole("tab", { name: "Bounty", exact: true }).click();
  return page;
}

async function fillCardBounty(from, to, card, name, choice, screenshot) {
  await api(to, "/api/amarket/bounty", { cardId: card, qty: 1, price: 1000 });
  const page = await openBounty(from);
  const [bounty] = await sql(
    `SELECT id FROM amarket_card_bounties
     WHERE poster_account_id = $1 AND card_id = $2 AND status = 'active'`,
    [accounts[to].id, card],
  );
  const row = page
    .locator("li")
    .filter({ hasText: accounts[to].nick })
    .filter({ hasText: name })
    .first();
  await row.waitFor();
  const select = row.getByLabel(`Card to deliver for ${name} bounty`);
  if (await select.count()) {
    await select.selectOption(choice ?? "clean");
  } else {
    assert(!choice, "infected card can be selected for the bounty");
  }
  await row.scrollIntoViewIfNeeded();
  if (screenshot) await shot(from, screenshot);
  const result = await action(page, "/api/amarket/bounty/fill", () =>
    row.getByRole("button", { name: "Fill", exact: true }).click(),
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const [done] = await sql(
    `SELECT status FROM amarket_card_bounties WHERE id = $1`,
    [bounty.id],
  );
  assert.equal(done.status, "filled");
}

let purchasedVirus;
let createdVirus;
let dataVirus;

try {
  for (const who of ["seller", "buyer", "victim", "report", "newbie"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: "block",
      ...(RECORD
        ? {
            recordVideo: {
              dir: "/tmp/virus-browser-videos",
              size: { width: 390, height: 844 },
            },
          }
        : {}),
    });
    const index = accounts[who].cookie.indexOf("=");
    await context.addCookies([
      {
        name: accounts[who].cookie.slice(0, index),
        value: accounts[who].cookie.slice(index + 1),
        url: BASE,
      },
    ]);
    pages[who] = await context.newPage();
    pages[who].setDefaultTimeout(10000);
    await dismiss(pages[who]);
  }

  await test("1. Sale of an uncamouflaged virus", async () => {
    purchasedVirus = await create("seller", "thin_loot");
    await listVirus("seller", "Thin Loot");
    await shot("seller", "01-vendita-virus");
    const sellerBefore = await money("seller");
    const buyerBefore = await money("buyer");
    await buy("buyer", "Viruses", "Thin Loot", "/api/amarket/buy");
    assert.equal(await money("seller"), sellerBefore + 980);
    assert.equal(await money("buyer"), buyerBefore - 1020);
    const [row] = await sql(
      `SELECT owner_account_id, status FROM viruses WHERE id = $1`,
      [purchasedVirus],
    );
    assert.deepEqual(row, {
      owner_account_id: accounts.buyer.id,
      status: "ready",
    });
    const page = await inventory("buyer", "Viruses");
    await page.getByRole("button", { name: /Thin Loot/ }).waitFor();
    assert.equal((await infections("buyer")).length, 0);
    await shot("buyer", "02-virus-comprato");
  });

  await test("2. Camouflage of a purchased virus", async () => {
    const before = await money("buyer");
    await camouflage(
      "buyer",
      purchasedVirus,
      { card: "yard-yardbirds-02" },
      "03-camuffamento-virus-comprato",
    );
    assert.equal(await money("buyer"), before - 100000);
    const [group] = await sql(
      `SELECT account_id, qty, camouflager_account_id, creator_account_id
       FROM infected_card_groups WHERE virus_id = $1`,
      [purchasedVirus],
    );
    assert.deepEqual(group, {
      account_id: accounts.buyer.id,
      qty: 1,
      camouflager_account_id: accounts.buyer.id,
      creator_account_id: accounts.seller.id,
    });
  });

  await test("3. Camouflage of a created virus", async () => {
    createdVirus = await create("seller", "slow_hack");
    const before = await money("seller");
    await camouflage(
      "seller",
      createdVirus,
      { card: "yard-yardbirds-01" },
      "04-camuffamento-virus-creato",
    );
    assert.equal(await money("seller"), before - 100000);
    const [group] = await sql(
      `SELECT qty FROM infected_card_groups WHERE virus_id = $1`,
      [createdVirus],
    );
    assert.equal(group.qty, 1);
    await pages.seller
      .getByRole("heading", { name: "Infected objects" })
      .scrollIntoViewIfNeeded();
    await shot("seller", "05-camuffamento-completato");
  });

  await test("4. Sale of an infected card chosen by the player", async () => {
    const clean = await cardTile("seller", "Wormy Wendy", false);
    assert.match(await clean.innerText(), /×3/);
    assert(!/infected/i.test(await clean.innerText()));
    const infected = await cardTile("seller", "Wormy Wendy", true);
    assert.match(await infected.innerText(), /1 Wormy Wendy infected/);
    await infected.scrollIntoViewIfNeeded();
    await shot("seller", "05-inventario-carte-separate");

    const listed = await listCard("seller", "Wormy Wendy", 1, true);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.hasVirus, true);
    await pages.seller.getByText("Virus attached").waitFor();
    await shot("seller", "06-vendita-carta-infetta");
    await buy(
      "victim",
      "Cards",
      "Wormy Wendy",
      "/api/amarket/buy",
      "07-acquisto-carta-compratore",
    );
    assert.deepEqual(await infections("victim"), [
      {
        virus_id: createdVirus,
        creator_account_id: accounts.seller.id,
        infector_account_id: accounts.seller.id,
      },
    ]);
    const [card] = await sql(
      `SELECT qty FROM amarket_holdings WHERE account_id = $1 AND card_id = 'yard-yardbirds-01'`,
      [accounts.victim.id],
    );
    assert.equal(card.qty, 1);
    const remaining = await cardTile("seller", "Wormy Wendy", false);
    assert.match(await remaining.innerText(), /×3/);
    assert.equal(
      await pages.seller.getByTestId("inventory-infected-card").count(),
      0,
    );
    const receivedCard = await cardTile("victim", "Wormy Wendy", false);
    assert(!/infected|virus/i.test(await receivedCard.innerText()));
    assert.equal(
      await pages.victim.getByTestId("inventory-infected-card").count(),
      0,
    );

    const second = await listCard("buyer", "Compost Carl");
    assert.equal(second.status, 200);
    assert.equal(second.body.hasVirus, true);
    await buy("victim", "Cards", "Compost Carl", "/api/amarket/buy");
    const all = await infections("victim");
    assert.equal(all.length, 2);
    assert(
      all.some(
        (infection) =>
          infection.virus_id === purchasedVirus &&
          infection.creator_account_id === accounts.seller.id &&
          infection.infector_account_id === accounts.buyer.id,
      ),
    );
  });

  await test("5. Sale of infected data", async () => {
    dataVirus = await create("seller", "dull_hack");
    await camouflage("seller", dataVirus, { data: 3 });
    let page = await inventory("seller", "Data", /Infected/);
    await page.getByRole("button", { name: "Sell to players" }).click();
    await page.getByLabel("Price per data").fill("100");
    const quantity = page.getByLabel("How many data", { exact: true });
    assert.equal(await quantity.inputValue(), "3");
    assert(await quantity.isDisabled(), "infected data is sold as a whole group");
    const [infectedPacket] = await sql(
      `SELECT id FROM data_packets WHERE infection_virus_id = $1`,
      [dataVirus],
    );
    const partial = await fetch(`${BASE}/api/market/list`, {
      method: "POST",
      headers: {
        cookie: accounts.seller.cookie,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        packetId: infectedPacket.id,
        qty: 2,
        price: 200,
      }),
    });
    assert.equal(partial.status, 400);
    assert.match(await partial.text(), /infected data group moves whole/i);

    await shot("seller", "08-vendita-dati-infetti");
    const listed = await action(page, "/api/market/list", () =>
      page.getByRole("button", { name: /^List for players/ }).click(),
    );
    assert.equal(listed.status, 200, JSON.stringify(listed.body));
    assert.equal(listed.body.listing.hasVirus, true);
    await buy(
      "victim",
      "Data",
      "DunaTheDog",
      "/api/market/buy-data",
      "09-acquisto-dati-compratore",
    );
    assert(
      (await infections("victim")).some(
        (infection) => infection.virus_id === dataVirus,
      ),
    );
    const received = await sql(
      `SELECT qty, infection_active FROM data_packets
       WHERE owner_account_id = $1 AND still_occupies_memory`,
      [accounts.victim.id],
    );
    assert.deepEqual(received, [{ qty: 3, infection_active: false }]);

    const npcVirus = await create("seller", "cash_siphon");
    await camouflage("seller", npcVirus, { data: 2 });
    page = await inventory("seller", "Data", /Infected/);
    assert.equal(
      await page.getByLabel("How many data", { exact: true }).inputValue(),
      "2",
    );
    const before = await money("seller");
    const sold = await action(page, "/api/market/sell-npc", () =>
      page.getByRole("button", { name: /^Sell now/ }).click(),
    );
    assert.equal(sold.status, 200, JSON.stringify(sold.body));
    assert.equal(await money("seller"), before + 200);
  });

  await test("6. Virus for sale is shown and cannot be camouflaged", async () => {
    let page = await inventory("report", "Viruses");
    await page.getByRole("button", { name: /Data Siphon/ }).waitFor();
    await shot("report", "10-virus-in-vendita-inventario");

    page = await open("report", "Virus");
    await page.getByRole("tab", { name: "Camouflage" }).click();
    const panel = page.locator("#virus-panel-camouflage");
    const select = panel.locator("select").first();
    assert.deepEqual(await select.locator("option").allTextContents(), [
      "Pick",
      "Data Siphon · For sale on BigBlackMarket",
    ]);
    assert(
      await select
        .locator(`option[value="${accounts.listed}"]`)
        .evaluate((option) => option.disabled),
    );
    const warning = panel.getByText(
      "This virus is for sale on BigBlackMarket. You can camouflage it after you cancel the listing.",
    );
    await warning.waitFor();
    const selectBox = await select.boundingBox();
    const warningBox = await warning.boundingBox();
    assert(
      selectBox && warningBox && warningBox.y >= selectBox.y + selectBox.height,
      "the sale warning appears below the virus selector",
    );
    assert(
      await panel
        .getByRole("button", { name: "Camouflage", exact: true })
        .isDisabled(),
    );
    await shot("report", "11-virus-in-vendita-spiegazione");

    page = await inventory("report", "Viruses", /Data Siphon/);
    const cancelled = await action(page, "/api/amarket/cancel", () =>
      page.getByRole("button", { name: "Cancel listing" }).click(),
    );
    assert.equal(cancelled.status, 200);
    page = await open("report", "Virus");
    await page.getByRole("tab", { name: "Camouflage" }).click();
    await select.selectOption(accounts.listed);
    assert.equal(await panel.getByText(/This virus is for sale/).count(), 0);
    await shot("report", "12-virus-scegliibile-dopo-annullamento");
  });

  await test("7. Clean and infected copies are listed separately", async () => {
    await camouflage("report", accounts.listed, {
      card: "yard-yardbirds-06",
    });
    const clean = await cardTile("report", "Rake Rick", false);
    assert.match(await clean.innerText(), /×3/);
    const infected = await cardTile("report", "Rake Rick", true);
    assert.match(await infected.innerText(), /1 Rake Rick infected/);
    await infected.scrollIntoViewIfNeeded();
    await shot("report", "13-inventario-tre-pulite-una-infetta");

    const first = await listCard("report", "Rake Rick", 1, true);
    assert.equal(first.status, 200);
    assert.equal(first.body.hasVirus, true);
    await pages.report.getByText("Virus attached", { exact: true }).waitFor();
    await shot("report", "14-vendita-copia-infetta-scelta");

    const second = await listCard("report", "Rake Rick", 2, false);
    assert.equal(second.status, 200);
    assert.equal(second.body.hasVirus, false);
    await pages.report.getByText("No virus attached").waitFor();
    await shot("report", "15-vendita-copie-pulite");

    for (const listing of [first, second]) {
      await api("report", "/api/amarket/cancel", {
        listingId: listing.body.id,
      });
    }
  });

  await test("8. Mail sends the chosen card and hides the virus from the recipient", async () => {
    const card = "yard-yardbirds-06";
    const [group] = await sql(
      `SELECT id, virus_id FROM infected_card_groups
       WHERE account_id = $1 AND card_id = $2`,
      [accounts.report.id, card],
    );
    await sendCardMail("report", "newbie", card, "Clean card");
    await receiveMail("newbie", "Clean card");
    assert.equal(await cardCount("newbie", card), 1);

    await sendCardMail(
      "report",
      "newbie",
      group.id,
      "Card for a protected player",
      "16-mail-scelta-carta-infetta",
    );
    await pages.report.getByText("Infected attachment").waitFor();
    await shot("report", "17-mail-mittente");
    await receiveMail(
      "newbie",
      "Card for a protected player",
      "18-mail-destinatario",
    );
    assert.equal(await cardCount("newbie", card), 2);
    assert.deepEqual(
      (await infections("newbie")).map((infection) => infection.virus_id),
      [group.virus_id],
    );
    assert.equal(await cardCount("report", card), 2);
  });

  await test("9. Bounty delivers the chosen card", async () => {
    const card = "yard-yardbirds-06";
    const infected = await seedCard("report", card, "slow_hack");
    await fillCardBounty(
      "report",
      "buyer",
      card,
      "Rake Rick",
      null,
      "19-bounty-scelta-carta-pulita",
    );
    assert.equal(await cardCount("buyer", card), 1);
    assert.deepEqual(await infections("buyer"), []);

    await fillCardBounty(
      "report",
      "newbie",
      card,
      "Rake Rick",
      infected.cardId,
      "20-bounty-scelta-carta-infetta",
    );
    assert.equal(await cardCount("newbie", card), 3);
    assert(
      (await infections("newbie")).some(
        (infection) => infection.virus_id === infected.virusId,
      ),
    );
    const tile = await cardTile("newbie", "Rake Rick", false);
    assert.match(await tile.innerText(), /×3/);
    assert.equal(
      await pages.newbie.getByTestId("inventory-infected-card").count(),
      0,
    );
    await tile.scrollIntoViewIfNeeded();
    await shot("newbie", "21-inventario-principiante-protetto");
  });

  await test("10. Protected newbie buys an infected card and infected data", async () => {
    const card = "yard-yardbirds-07";
    await seedCard("seller", card, "cash_siphon");
    const listed = await listCard("seller", "Weed Wally", 1, true);
    assert.equal(listed.status, 200);
    await buy(
      "newbie",
      "Cards",
      "Weed Wally",
      "/api/amarket/buy",
      "22-acquisto-principiante-protetto",
    );
    assert.equal(await cardCount("newbie", card), 1);

    const [packet] = await sql(
      `INSERT INTO data_packets
         (owner_account_id, subject_kind, subject_id, subject_label, qty,
          source, usable_for_scam_sale, still_occupies_memory)
       VALUES ($1, 'player', $2, 'Test player', 4, 'steal', TRUE, TRUE)
       RETURNING id`,
      [accounts.seller.id, accounts.newbie.id],
    );
    await sql(
      `UPDATE player_state SET memory_used = memory_used + 4 WHERE account_id = $1`,
      [accounts.seller.id],
    );
    const [virus] = await sql(
      `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
       VALUES ($1, $1, 'data_siphon', 'consumed') RETURNING id`,
      [accounts.seller.id],
    );
    await sql(
      `UPDATE data_packets SET infection_active = TRUE, infection_virus_id = $2,
         infection_creator_account_id = $3, infection_camouflager_account_id = $3,
         infection_virus_type = 'data_siphon' WHERE id = $1`,
      [packet.id, virus.id, accounts.seller.id],
    );
    const { bounty } = await api("newbie", "/api/market/bounty", {
      subjectKind: "player",
      subjectId: accounts.newbie.id,
      qty: 4,
      price: 1000,
    });
    const page = await openBounty("seller");
    const select = page.getByLabel(/^Data to deliver for /);
    await select.selectOption(packet.id);
    await select.scrollIntoViewIfNeeded();
    await shot("seller", "23-bounty-scelta-dati-infetti");
    const row = page.locator("li").filter({ has: select });
    const filled = await action(page, "/api/market/bounty/fill", () =>
      row.getByRole("button", { name: /^Fill/ }).click(),
    );
    assert.equal(filled.status, 200, JSON.stringify(filled.body));
    const [done] = await sql(
      `SELECT status FROM market_bounties WHERE id = $1`,
      [bounty.id],
    );
    assert.equal(done.status, "filled");
    const newbieInfections = await infections("newbie");
    assert.equal(newbieInfections.length, 4);
    assert(
      newbieInfections.some((infection) => infection.virus_id === virus.id),
    );
    const [shield] = await sql(
      `SELECT newbie_shield_ended FROM player_state WHERE account_id = $1`,
      [accounts.newbie.id],
    );
    assert.equal(shield.newbie_shield_ended, false);
    const received = await sql(
      `SELECT qty, infection_active FROM data_packets
       WHERE owner_account_id = $1 AND still_occupies_memory`,
      [accounts.newbie.id],
    );
    assert.deepEqual(received, [{ qty: 4, infection_active: false }]);
  });

  await test("11. Second virus depends on who camouflaged it", async () => {
    const card = "yard-yardbirds-08";
    // The victim already has Slow Hack camouflaged by the seller.
    const duplicate = await seedCard("seller", card, "slow_hack", "buyer");
    await sendCardMail("seller", "victim", duplicate.cardId, "Another card");
    const before = await cardCount("victim", card);
    await receiveMail("victim", "Another card", "24-consegna-virus-duplicato");
    assert.equal(await cardCount("victim", card), before + 1);
    assert(
      !(await infections("victim")).some(
        (infection) => infection.virus_id === duplicate.virusId,
      ),
    );

    const different = await seedCard("report", card, "slow_hack", "seller");
    await fillCardBounty(
      "report",
      "victim",
      card,
      "Bird Poop Bill",
      different.cardId,
    );
    assert(
      (await infections("victim")).some(
        (infection) =>
          infection.virus_id === different.virusId &&
          infection.infector_account_id === accounts.report.id,
      ),
    );
  });

  await test("12. Original creator is infected by a virus another player camouflaged", async () => {
    const card = "yard-yardbirds-07";
    const returned = await seedCard("buyer", card, "thin_loot", "seller");
    const listed = await listCard("buyer", "Weed Wally", 1, true);
    assert.equal(listed.status, 200);
    await buy(
      "seller",
      "Cards",
      "Weed Wally",
      "/api/amarket/buy",
      "25-acquisto-creatore-originale",
    );
    assert.equal(await cardCount("seller", card), 1);
    assert(
      (await infections("seller")).some(
        (infection) =>
          infection.virus_id === returned.virusId &&
          infection.creator_account_id === accounts.seller.id &&
          infection.infector_account_id === accounts.buyer.id,
      ),
    );
  });
  await test("13. Mail proposes the whole infected data group", async () => {
    const [virus] = await sql(
      `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
       VALUES ($1, $1, 'thin_loot', 'consumed') RETURNING id`,
      [accounts.report.id],
    );
    const [packet] = await sql(
      `INSERT INTO data_packets
         (owner_account_id, subject_kind, subject_id, subject_label, qty,
          source, usable_for_scam_sale, still_occupies_memory,
          infection_active, infection_virus_id, infection_creator_account_id,
          infection_camouflager_account_id, infection_virus_type)
       VALUES ($1, 'npc', 'browser-mail-data', 'Mail test data', 8,
               'steal', TRUE, TRUE, TRUE, $2, $1, $1, 'thin_loot')
       RETURNING id`,
      [accounts.report.id, virus.id],
    );
    await sql(
      `UPDATE player_state SET memory_used = memory_used + 8 WHERE account_id = $1`,
      [accounts.report.id],
    );
    const page = await openMail("report");
    await page.getByRole("button", { name: "Compose", exact: true }).click();
    await page.locator("#mail-compose-to").fill(accounts.victim.nick);
    await page
      .getByRole("option", { name: new RegExp(accounts.victim.nick) })
      .click();
    await page.getByLabel("Title").fill("Whole data group");
    await page.getByRole("button", { name: "Attach from inventory" }).click();
    await page.locator(`[data-attach-id="${packet.id}"]`).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    const quantity = page.getByLabel("Data to send");
    assert.equal(await quantity.inputValue(), "8");
    assert(await quantity.isDisabled());
    await quantity.scrollIntoViewIfNeeded();
    await shot("report", "26-mail-gruppo-dati-intero");
    const sent = await action(page, "/api/mail/send", () =>
      page.getByRole("button", { name: "Send", exact: true }).click(),
    );
    assert.equal(sent.status, 200, JSON.stringify(sent.body));
    await receiveMail("victim", "Whole data group");
    assert(
      (await infections("victim")).some(
        (infection) => infection.virus_id === virus.id,
      ),
    );
  });

  await test("14. Data being camouflaged and listed data are unavailable", async () => {
    const [virus] = await sql(
      `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
       VALUES ($1, $1, 'slow_hack', 'ready') RETURNING id`,
      [accounts.report.id],
    );
    const packets = [];
    for (const [subject, label, qty] of [
      ["browser-camouflage", "Camouflage test data", 7],
      ["browser-listed", "Listed test data", 6],
    ]) {
      const [packet] = await sql(
        `INSERT INTO data_packets
           (owner_account_id, subject_kind, subject_id, subject_label, qty,
            source, usable_for_scam_sale, still_occupies_memory)
         VALUES ($1, 'npc', $2, $3, $4, 'steal', TRUE, TRUE)
         RETURNING id`,
        [accounts.report.id, subject, label, qty],
      );
      packets.push(packet.id);
    }
    await sql(
      `UPDATE player_state SET memory_used = memory_used + 13 WHERE account_id = $1`,
      [accounts.report.id],
    );
    await api("report", "/api/virus/camouflage", {
      virusId: virus.id,
      disguiseKind: "data",
      packetId: packets[0],
      dataQty: 7,
    });
    const { listing } = await api("report", "/api/market/list", {
      packetId: packets[1],
      qty: 6,
      price: 1000,
    });

    let page = await inventory("report", "Data", /Camouflage test data/);
    await page
      .getByText(/7 data camouflaging/)
      .first()
      .waitFor();
    assert.equal(
      await page.getByRole("button", { name: /^Sell now/ }).count(),
      0,
    );
    await shot("report", "27-dati-in-camuffamento-non-vendibili");

    page = await open("report", "Virus");
    await page.getByRole("tab", { name: "Camouflage" }).click();
    const panel = page.locator("#virus-panel-camouflage");
    const selects = panel.locator("select");
    await selects.nth(1).selectOption("data");
    assert.equal(
      await panel.locator(`option[value="${packets[1]}"]`).count(),
      0,
    );
    await shot("report", "28-dati-in-vendita-esclusi-camuffamento");

    await api("report", "/api/market/cancel", { listingId: listing.id });
    page = await open("report", "Virus");
    await page.getByRole("tab", { name: "Camouflage" }).click();
    await page
      .locator("#virus-panel-camouflage select")
      .nth(1)
      .selectOption("data");
    await page
      .locator(`#virus-panel-camouflage option[value="${packets[1]}"]`)
      .waitFor({ state: "attached" });

    await sql(
      `UPDATE viruses SET camouflage_ends_at = now() - interval '1 second'
       WHERE id = $1`,
      [virus.id],
    );
    await api("report", "/api/virus");
    page = await inventory("report", "Data", /Camouflage test data/);
    assert.equal(
      await page.getByLabel("How many data", { exact: true }).inputValue(),
      "7",
    );
  });

  await test("15. Newbie whose protection expired receives the object without delay", async () => {
    await sql(
      `UPDATE accounts SET created_at = now() - interval '20 days' WHERE id = $1`,
      [accounts.newbie.id],
    );
    await sql(
      `UPDATE player_state SET newbie_shield_ended = FALSE WHERE account_id = $1`,
      [accounts.newbie.id],
    );
    const infected = await seedCard(
      "buyer",
      "yard-yardbirds-08",
      "dull_hack",
    );
    const listed = await listCard("buyer", "Bird Poop Bill", 1, true);
    assert.equal(listed.status, 200);
    const started = Date.now();
    await buy("newbie", "Cards", "Bird Poop Bill", "/api/amarket/buy");
    assert(Date.now() - started < 10000);
    assert(
      (await infections("newbie")).some(
        (infection) => infection.virus_id === infected.virusId,
      ),
    );
    const [shield] = await sql(
      `SELECT newbie_shield_ended FROM player_state WHERE account_id = $1`,
      [accounts.newbie.id],
    );
    assert.equal(shield.newbie_shield_ended, true);
    await shot("newbie", "29-principiante-protezione-scaduta");
  });

} catch (error) {
  process.exitCode = 1;
} finally {
  for (const [who, page] of Object.entries(pages)) {
    const video = page.video();
    await page.context().close();
    if (video) {
      try {
        await video.saveAs(path.join(OUT, `video-${who}.webm`));
      } catch (error) {
        console.error("Could not save video", error);
      }
    }
  }
  await browser.close();
  fs.writeFileSync(
    path.join(OUT, "risultati-browser.json"),
    JSON.stringify(results, null, 2),
  );
  await db.end();
}
