# H4CK / Future Hackers

Alpha for the shared MMO “OS” game (server-authoritative).

**Version:** `0.1.0-alpha.3` (see [CHANGELOG.md](./CHANGELOG.md); StatusBar account menu shows `v` + this string).

**Stack:** TypeScript monorepo, React + Vite PWA (`apps/web`), Node + Fastify (`apps/server`), PostgreSQL, Redis.

UI copy is **English**. This repo does not include VPS deploy yet.

Design / balance docs (project store, not in this git tree): `project-context`, `sistemi-gioco`, `mondo`, `economia-e-progressione`, `audit-e-roadmap`; keep numbers in sync with `packages/shared`.

Agent map (monorepo layout, where formulas live, smoke commands, conventions): see **[AGENTS.md](./AGENTS.md)**.

## Prerequisites

- Node.js **20+**
- Docker (for Postgres + Redis in development), or local Postgres/Redis with the same URLs as `.env.example`

## Quick start

One command (recommended):

```bash
npm run dev
```

That runs `scripts/dev.sh`: creates `.env` if missing, starts Postgres + Redis via `docker compose`, `npm install`, migrations, then API + web together.

- Web: [http://localhost:5173](http://localhost:5173); use **`localhost`**, not `127.0.0.1` (`CORS_ORIGIN` defaults to `http://localhost:5173`)
- API: [http://localhost:3001](http://localhost:3001)
- Health: [http://localhost:3001/health](http://localhost:3001/health)
- Global clock: [http://localhost:3001/api/clock](http://localhost:3001/api/clock)

The Vite dev server proxies `/api`, `/health`, and `/ws` to the API (leave `VITE_API_URL` empty in the web app so the proxy + cookies stay same-origin).

Flags for the one-shot script:

| Flag | Effect |
|------|--------|
| `SKIP_DOCKER=1` | Skip compose; you already have Postgres/Redis matching `.env` |
| `SKIP_INSTALL=1` | Skip `npm install` |
| `SKIP_MIGRATE=1` | Skip migrations |

Example: `SKIP_DOCKER=1 npm run dev`

Manual steps (same as the script, if you prefer):

```bash
docker compose up -d
cp .env.example .env   # script also links apps/server/.env → root .env
npm install
npm run db:migrate
npm run dev:server     # terminal 1
npm run dev:web        # terminal 2
# or: npm run dev:apps  # both apps only, no infra
```

No Docker? Install Docker Desktop / Engine, **or** run local Postgres + Redis with the URLs in `.env.example`, then `SKIP_DOCKER=1 npm run dev`.

## What’s in this slice

1. **Monorepo** workspaces: `apps/web`, `apps/server`, `packages/shared`
2. **Postgres** schema + migrations `001` to `037` + **Redis** client ready
3. **Auth stub**: email + password (httpOnly session cookie); OAuth Google/Apple routes return `501` hooks
4. **Global game clock** at `GET /api/clock` (shared server epoch; game midnight = `00:00` on that timeline). Status bar shows `HH:MM` only, no UTC/timezone label
5. **WorkWorkWork**: 5 NPC jobs, one active public job, server-side salary (full on login day / 30% absence at midnight UTC, cap 30 days); player-company **search / best+new rankings / apply**; when employed at a player company the public jobs section is replaced in-place by the employee RO desk (+ 2 oldschool charts); public NPC job and player-company employment are mutually exclusive
6. **MoneyBank**: balance + ledger movements; **DEV** click grant **+1_000_000** (no auto floor) when `NODE_ENV=development` or `DEV_CHEATS=1` (hard-off in production)
7. **Store**: **MoneyBank** free (not preinstalled); **F.I.G.A.** free (not preinstalled); **GlobalNews23** free (Store download, not preinstalled); **Missions** free (Gambero opens it at the end of the tutorial); **Casyno** free (download after the tutorial); **Amarket** free; paid unlocks: **WorkWorkWork** **50**, **ServerHub** **100**, **H4CK** **200**, **DataCrawlers** **10_000**, **Stock&Tonic** **25_000**, **Syndicate Coordinator** **25_000**, **B.I.T.C.H.** **50_000**, **Dead Drop Donut** **80_000**, **BigBlackMarket** **800**, **Entrepeniour** **100_000**; **Mail** free; **Virus** **420_000**; **Antivirus** **123_000**; **FakeNewser** **5_000_000**; **AIHelpers** **1_000_000**; **UserFaces** preinstalled. **Amarket** free daily shop for cards, server parts, viruses, and vanity items. Each game day it puts **4** cards, **6** parts, and **2** virus types on sale, with no player-count gate. The shelf mixes cards, parts, viruses, and special items, and that mixed order stays the same until the next restock. Each slot first picks a band, then one remaining item in that band. Stock, prices, shelf counts, and band weights stay as already decided and are recalculated at each daily restock. Server part prices: level 1 **100_000**, level 2 **500_000**, level 3 **2_200_000**, level 4 **10_600_000**, level 5 **50_000_000**. Each virus costs **200_000** money for every creation day of that type. Each of **50** super rare objects has a **1 in 10_000** chance each game day to appear with stock **1** at price **100**. Ultra rare cards appear in the cards section with **0.01%** chance, stock **1**, price **1_000_000**. Collectible cards, packs, parts, and special objects live in BigBlackMarket. Virus offers show the same USB stick model used elsewhere, rotating on the shop shelf and in the offer detail.
8. **ServerHub**: Store unlock **100**. **5 axes** (EN UI): **Disk** (cap ×5 / cost ×11; first server **1000** → cap **1000**), **CPU** / **Bandwidth** / **Firewall** (base **10** ×**1.2**/level; first upgrade formula **2200** then list rounding; CPU/Firewall cost ×**1.82**/level, Bandwidth ×**1.50**/level), **Data Yield** (max **20** levels; first **10000** then ×**1.84**, then list rounding; steal qty `ceil(10×1.32^k)`…`ceil(20×1.32^k)` for personal Steal only). Daily upkeep `floor(45 × 1.2^avgCombatLevel)`. API ids memory/power/speed/security/loot. No server → stats **1**, cap **100**. From upgrade level **10**, each axis also consumes one matching server part (hard disk, processor, network card, firewall module, decoder): levels 10 to 14 use part level 1, 15 to 19 level 2, 20 to 24 level 3, 25 to 29 level 4, 30 and above level 5. Decoder only to level 3 because Data Yield max is 20. **Backup** first free, then **10000**
9. **Disk full** blocks Steal data / new Backup / buy data / DataCrawlers steal runs
10. **UserFaces**: unique nick (case-insensitive; 3 to 24 letters, numbers, underscore; labeled bots start with a visible `-bot` suffix that only Admin can drop), profile bio, DM chat over **WebSocket** (`/ws`) + REST fallback; mute / block / report (report = log only). Public profile page with encrypted intel; uniform profile actions (**Hack**, **Add to friends**, **Add to targets**, **Message**: icon + label). **Message** always shown on other profiles (disabled with reason when `canMessage` is false, e.g. most NPCs). **Hack** opens H4CK with that target prefilled. **Friends** = one-way direct add (mute/block pattern, no request/accept). **Targets** = private attack list (owner-only). Home shows showcase posts when a player adds an inventory item to the profile showcase, with a heart. Profile **Data** shows person data only after Spy; **Photos** shows showcased items. Showcased items leave inventory and stay locked until the owner removes them.
11. **H4CK**: Wizard is **target first**, then hack type (prefilled target from UserFaces **Hack** skips to type). Steal data (persistent copies, victim stock untouched, no TTL; yield uniform **10 to 20** data units at Data Yield 0, wider with ServerHub Data Yield; duration `max(floor, 120×Sec/V × **2**)` ) · Scam (**requires ≥1 data unit**; piecewise take **0.01%** at 1 data, **10%** at 100, **25%** at 1000, **50%** at 100000, linear between those points; consumes data on success; duration **1 to 5 min**) · **Spy** (players + person NPCs; **no** held-data gate, free, never consumes data; duration = Steal; success = Steal + **20**pp capped at **95%**; unlocks profile intel snapshot) · **Hidden Port** (any target; **10 000** at start; Steal-like job; 24h attacker+DataCrawlers buff +**10**pp cap **95%** / duration **×0.5**; refresh replaces; notify player only on fail) · **Sabotage** (companies; **10 000** + **100** company data on success; each success **compounds −5%** daily income for 24h, no cap; seed companies also cut nation recharge) · **Block Services** (nations; **100 000**; each success **compounds −10%** seat income + nation recharge for 24h; notify seat founders) · **Electoral Interference** (nations; **50 000**; Disinfo-like job; 24h attacker+DataCrawlers **×2** Disinfo shift; refresh replaces) · **Counter-hack** (free; self / own company / other players; fixed **15 min / 80%**; no Interception on fail; 12h per-planter cooldown; one active shield per target: **−15**pp floor **5%** and **+0.25** duration for 24h; a later success does not add a second shield and does not refresh the current one) · timed effects live in `temporary_effects` · Scam person picker = held-data list (no search); Steal/Spy person picker = text search · Seeded **NPC people** money **1k to 100k** from Sec (never depletes on scam), plus **DunaTheDog** (Sec 1, fixed money **10**, Steal **10s** only during unfinished Gambero tutorial then normal person floor) and provisional **HardenedRack_NPC** (Sec 62 / Firewall level 10, fixed **500k**); **NPC companies** **100k to 1M** from Sec (same infinite assumption) · Players / player companies / nations still lose money; nations recharge **23%** of seated production · **Disinfo**, **Block Services**, and **Electoral Interference** start from **FakeNewser** (nation × product × up|down; `max(floor, steal_raw×2.5)` for Disinfo) · data sale lives in **BigBlackMarket** (not H4CK) · security-band pyramid + 23 nations + player companies · newbie shield (ends when any ServerHub upgrade reaches level **5** or after **14** play days, whichever comes first; held data does not end it; once lost, forever) · daily Scam limit on new players (first **14** game days, even without the shield: all Scams together take at most **25%** of the midnight balance; a Scam over the limit is refused at start) · **Parallel Threads** upgrades (first **5000**, then ×**5**; each adds one concurrent **manual** hack slot; same targets allowed; default **1** without upgrades; DataCrawlers unchanged) · **History** tab (settled jobs for this player, manual + DataCrawlers, newest first; type/outcome/origin filters, optional single DataCrawlers slot; server-side pagination; stores start money cost on `hack_jobs.money_cost`) · new offensive types are **manual only** (DataCrawlers do not run them; they still inherit attacker-scoped Hidden Port / Electoral buffs)
12. **DataCrawlers**: unlock **10_000**; **maximum 10** crawlers per player (1st **free**, then **100k × 3^(n−2)** → 100k, 300k, 900k… up to slot 10 = **656M** after list rounding); a crawler always steals on the easy band (success ≥80%); prepaid runs **1 to 30** days (linear **1k→30k**, **1k**/day/crawler, 24h offline); each crawler starts at Data Yield level **1** and can be raised to **20**; steal qty uses the same curve as ServerHub Data Yield at the crawler level (`ceil(10×1.32^k)`…`ceil(20×1.32^k)`); crawler upgrade price is half the ServerHub Data Yield list price for that passage, then the same list rounding; Accountant and Hub Subsidy apply; the crawler upgrade does not need a server; a crawler run needs a server; ServerHub Data Yield does not change crawler loot; targets **player|npc|company|state** (player companies included; skip newbie-shielded players and the crawler owner); fail Interception **×1** (same as manual); stop on disk full / police / run end. Crawler hack completion alerts are **off** by default; each crawler has a button to turn that crawler's notifications on or off. Manual H4CK hack alerts are unchanged.
12b. **AIHelpers**: unlock **1_000_000**, not preinstalled; **maximum 10** helpers, separate from DataCrawlers (first **free**, second **1_000_000**, then from the third to the tenth each costs **5** times the previous one, up to **390_625_000_000**, without rounding); each helper keeps one chosen target and one chosen hack from H4CK or FakeNewser, without Hidden Port; Scam uses a chosen data quantity; Disinformation uses a chosen product and up or down; prepaid runs **1 to 30** days at **100_000**/day; a run needs a server and the matching hack app; first strike starts at once, then the helper waits the full pause after each attack ends; pause starts at **4** hours and six upgrades take it to **1** hour; the first pause upgrade costs **3_000_000** and each later pause upgrade costs **3** times the previous one, without rounding; Data Yield matches crawler Data Yield; Accountant and Hub Subsidy apply; upgrades and retarget only at rest; stop without refund; if the target cannot be hit, skip and retry after the pause. Attack start costs already in the game still apply.
12c. **Casyno**: free, after the tutorial. Slot machine, whole bets **100 to 1_000_000**, manual spins only. Normal wins, same chance at every bet: **2×** 1 in 5 spins, **5×** 1 in 20, **20×** 1 in 125, **100×** 1 in 1_250, **500×** 1 in 5_000 (average return **99%**). Of the rest **75%** feeds one shared jackpot (0.75% of every bet) and **25%** leaves the game. Jackpot chance **1 in 100_000** spins at every bet; the winner takes all and the jackpot restarts at 0. Latest winner shown in Casyno and GlobalNews23. Every spin is in the ledger; only the jackpot alerts
13. **Gambero**: mysterious + funny UserFaces NPC; keyed EN onboarding (work → ServerHub → H4CK → Steal on DunaTheDog → BigBlackMarket → Scam → backup → police; CivicNet Domo is **not** a required step); progress persisted in `gambero_onboarding` (no reset every login). After `done`, Gambero installs **Missions** and says further jobs come from that app. Daily Missions reward is one quarter of the cheapest next ServerHub upgrade; weekly is two thirds, rounded. Old Gambero daily jobs stay retired.
13b. **Missions**: free app after the tutorial. Two pages: **3** daily jobs and **3** weekly jobs (each one strong target or two targets). Daily jobs use different actions and targets; an action repeats on another target only when fewer than 3 are possible. Targets do not repeat inside the same day or the same week. Daily and weekly-multiple targets sit slightly above the server Firewall, with Steal success from **50%** to **80%**. A strong weekly target uses Steal success from **30%** to **50%**. The week starts on Monday UTC. Jobs mix Steal, Scam, and other actions the player can start now. Nation Disinformation, Block Services, and Electoral Interference are assigned only when FakeNewser is already installed. A daily job can also be one of four trade jobs, drawn with the same chance as each hack type and only when the player can do it now: send any card or at least **10** data to any player in one Mail, or buy any card on Amarket or BigBlackMarket, or at least **10** data in one purchase on BigBlackMarket. Amarket shop cards and player listings count, Bounties do not. Packs stay closed until opened in Inventory. Infected items count. Newbie shield always applies. Each daily job pays one quarter of the cheapest next ServerHub upgrade; each weekly job pays two thirds, rounded. Finishing all 3 daily jobs grants a Standard pack; finishing all 3 weekly jobs grants a Premium pack.
14. **BigBlackMarket**: unlock **800** from Store (Gambero funds it in onboarding); the only market and inventory for data, collectible cards, packs, server parts, special objects, and viruses; immediate NPC sale **100×qty**; P2P listings (seller price of at least **1** in total for data, cards and viruses, **7-day** TTL); **Bounty** buy-orders on player/company/nation data, cards, and ready viruses (exact qty, poster escrows buyer total, same **2%+2%** fee and **7-day** TTL; fill all-or-nothing; cancel/expire refunds); listed data stays in seller memory until sold; buy/fill data needs free memory ≥ qty on the receiver. Game cards leave this Store and are sold in Amarket.
15. **Police / Interception**: UI label **Interception** (API field stays `tracking`). Fail bump is **dynamic** by target kind: people **5%–20%**, companies **15%–50%**, nations **50%–80%** blended by raw fail chance (`hackSuccessChance`); decay base **7 days** (Lay Low shortens); raid confiscates unprotected data; lock **30 min + 1 min / 10 data** (cap **3h**); Interception → **half** after raid (Burner Identity lowers); Backup marks data protected; Interception bar on the home H4CK countdown card (when H4CK is installed) + lock countdown (UserFaces only); OS notification. **Dead Drop Donut** Store **80 000**: Log Wipe / Zombie Proxies / Lay Low / Burner Identity (5 levels, 20k×5 each)
16. **OS shell** status bar: `[game clock] … [fake wifi][fake battery]` (random decorative fill, no device APIs); no game-name brand; home = 4-column grid (MoneyBank widget spans 2 columns) + decorative clock / H4CK progress donuts above (fill as the hack completes, center shows percent, accessible remaining time, shrink when many Parallel Threads are active); reorder enters only after long-press (jiggle edit mode, Done / tap-outside to exit; respects prefers-reduced-motion); wires UserFaces, Store, ServerHub, H4CK, DataCrawlers, BigBlackMarket, Work, MoneyBank, Entrepeniour, GlobalNews23, F.I.G.A., Stock&Tonic
17. **Entrepeniour**: Store unlock **100_000**; **own company only** (found + boss tools); founding is **free**; pick nation + one of **20** bipolar sectors; productivity = **Σ** employee prod × nation affinity × **HQ 1.5**; income **per seat** `floor(260 × prod^1.30 × nationMod)` then summed; seat mgmt **10_000**/day; extra seat wallet cost **10_000_000** then **×3** each (30M, 90M, …); headcount cap HQ **10** + **5**/extra seat; P2P accept·reject applicants / fire (join/leave/search live in WorkWorkWork; **no** hire-by-nick); employee & founder salaries any integer ≥0 up to technical safe-integer stop (midnight payroll all-or-nothing on the full total; no combat gate, no design % cap); employee prod +12/−5 (overdrive +1, miss snaps to 100); home/app title randomly misspelled each open
17b. **Admin**: command-line role (`npm run admin:grant -- <UserFacesNick>` / `admin:revoke`); Admin OS app installed only for admins (never in Store); view players / adjust money / unlock Store apps / rename a living player's or labeled bot's UserFaces public name (a bot may keep or drop the `-bot` suffix) / set ServerHub levels (Disk, CPU, Bandwidth, Firewall, Data Yield; no money moves; Data Yield up to its maximum level 20, the other axes up to technical limits: Disk 10 so the memory cap fits the database column, CPU 48, Bandwidth 71, Firewall 48 while the next upgrade price stays a safe integer; Disk 0 means no server and requires every other axis at 0) / block or delete accounts / game stats; **invite codes** (optional tooling if `REGISTRATION_MODE=invite`; generate, list, revoke) also via `npm run admin:invite`; audit log; blocked accounts cannot log in (sessions cleared). Does **not** edit F.I.G.A. leaderboard scores. New registration uses `REGISTRATION_MODE=invite|open` (default **open**, no one-time code). Existing accounts keep logging in without a code.
17c. **Labeled player bots**: five real accounts created with public names ending in `-bot` (`Kayloren67-bot`, `muchomacho-bot`, `novaItsComing-bot`, `Kira-bot`, `BeastExe-bot`); the suffix can be dropped later without losing the internal bot label. They follow the same game rules as human accounts (Gambero tutorial, Store prices, newbie shield). Daily rhythm after tutorial: **2 to 4** Steals and **1 to 2** BigBlackMarket sales per bot. They also work, trade small Stock&Tonic orders, play mediocre F.I.G.A., buy listings, and buy plus activate DataCrawlers. Humans cannot register a `-bot` name. Admin sees an internal bot flag, can turn activity off, and can rename a bot without the suffix (the account stays a labeled bot; `ensure` does not restore the suffix). Create or toggle with `npm run admin:player-bots -- ensure|enable|disable|status`; `strip-suffix` drops `-bot` from the five official bots' public names (audited, skips a name already taken).
17d. **Stock&Tonic** prices and cash: every listing has **1 000 000** shares, and the fair and IPO price is (company cash + 30 days of positive daily net) / **1 000 000**, for player and world companies. Buys add to company cash (`npc_free_cash` for world companies). A sale to the bank is paid from the same cash and is refused in full when cash does not cover it; there is no buyback reserve. The listing detail returns how many shares the cash covers, how many you can sell now, and how many shares you can still trade on that title today. Each player may trade at most **50 000** shares of one title in a UTC game day; buys and sells count together and the count resets at midnight. An order above what remains is refused and shows how many shares remain. Trade impact is `tanh(quantity / 10 000)` with no 2 percent multiplier. The price after a trade is rounded to the nearest whole number (minimum 1).
18. **GlobalNews23**: free Store download (not preinstalled; same flow as MoneyBank); geopolitics desk (23 nations, live product prefs, allies, friends, and enemies from preference similarity); modern world atlas colored by product taste and live alliances; nation list with flags, history, and relations; prefs shift via FakeNewser **Disinfo**
19. **F.I.G.A.**: free Store download (not preinstalled). One-button duel (still = guard; strike 0.2s then 0.4s exposed; 2nd blocked strike in a row breaks guard; round countdown 3/2/1/GO); level **n** base points = **100 × n** (level 1 = **100**, level 2 = **200**, …); clear-speed bonus up to **+50%** of that level on combat ticks after countdown (full at ≤**480** ticks / 8s @60 Hz, zero at ≥**1800** ticks / 30s, linear in between); levels unlimited in play (technical submit cap **500** fights; scores as decimal strings / NUMERIC); enemy HP base **2** then ×**1.023** compound per round; computer foe uses seeded imperfect AI (reaction 0.32–0.60s→0.05–0.20s, miss opening 60%→15%, bad strikes / idle pressure; **logarithmic** skill; constants in `packages/shared/src/figa.ts`); server replays the command log; best score always on the top-**20** board; champion prize **10 000** fixed each time first place changes hands (no pay while improving as current #1); in-app **Arena Champion** badge only
20. This README

Next slices follow architecture §10 (hardening leftovers → …).

### Verify BigBlackMarket (manual)

1. Fund wallet ≥ **800**, install **BigBlackMarket** from Store (icon appears on home).
2. Own data (Steal data in H4CK). Open BigBlackMarket → **Sell** → **Sell NPC** for instant **100×qty**, or set a price of at least **1** and **Publish listing**.
3. Confirm data still counts toward seller memory while listed; NPC sale refuses until cancel.
4. Second account with BigBlackMarket + free memory → **Store** → **Buy** → buyer pays list+2%, seller receives list−2%; buyer gets `source=buy` data; seller memory frees.
5. Leave a listing 7 days (or set `expires_at` in DB) → disappears as expired; data stays with seller.
6. **Bounty** tab: post a buy order (player/company/nation, qty, price per data). Wallet loses buyer total immediately. Second account with enough data on that subject → **Fill** → filler gets list−2%, poster receives the data. Cancel refunds escrow.
7. Smoke: `npm run test:smoke` (includes `market` and `bounty`).

### Verify H4CK (manual)

1. Install **H4CK** from Store. Open the app (wizard starts on **Target**).
2. Pick a person (search) → choose **Steal data** → confirm. Wait for job end (or use Dev force-complete in Vite).
3. Confirm MEM used rises (no TTL) and NPC `data_stock` is unchanged; the target shows under **Your data** on the Target step.
4. Open Target again: search a person (substring match on nick or NPC name), or pick from **Your data** below the search (targets you already hold data on, sorted by quantity; useful for Scam).
5. **Scam** → money moves; data consumed on success. **Spy** → intel snapshot unlock; no data required or spent.
6. From UserFaces profile → **Hack** opens H4CK on the type step with that target prefilled (type grid must show immediately; status load must not clear the prefilled target).
7. Sell data in **BigBlackMarket** (NPC or player listing), not in H4CK.
8. Fill memory to cap → Steal data / Start AI / Backup / buy data refuse.
9. Fresh player with &lt;50 data is protected; shield ends at 14 play days, CPU level 2, or ≥50 data, and once lost stays lost forever.
10. Smoke: `npm run test:smoke` (includes `h4ck`).

### Verify police / Interception (manual)

1. Fail Steal/Scam jobs (H4CK DEV panel **Force fail (Interception)** while a job runs, or natural roll). Home / H4CK **Interception** bar rises by a **dynamic** amount (people about **5%–20%**, companies **15%–50%**, nations **50%–80%**, scaled by how hard the target was versus your power).
2. Buy **Backup** in ServerHub : data show **backed up**; new steals stay **at risk**.
3. Force Interception near full (`tracking ≈ 0.95`) then fail once → OS **police_lock** notification; unprotected data gone; lock countdown; only **UserFaces** opens; Interception ≈ **50%**.
4. Lock length = **30 min + 1 min per 10 confiscated data** (cap **3h**).
5. Smoke: `npm run test:smoke` (includes `police` gradient endpoints).

### Design choices (simple defaults)

- Hack duration: Steal `max(floor, 120×Sec/V × **2**)`; Scam `clamp(ceil(steal_raw/48), **1**, **5**)` min; Disinfo `max(floor, steal_raw×2.5)`. Floors player/NPC **30m**, company/state **120m** (steal/disinfo only). Success: `1/(1+(Sec/(2.3×P))^1.3)` + Network Tech **+2%**; Steal/scam/disinfo share raw success formula (no steal floor); SE job ×**0.97** on time.
- Scam %: piecewise of **available** victim money. **0.01%** at 1 data, **10%** at 100, **25%** at 1000, **50%** at 100000. Between those points the take rises by the same amount for each extra data. Above 100000 it stays **50%**. **Requires n≥1** to start. Take is `floor(balance × pct)`, so a small balance can yield 0. **No** floor 500 / **no** softcap. Success consumes used data (up to 100000), **including nations**. Nations recharge daily **23%** of seated company production (not taken from companies).
- Syndicate Coordinator: group attacks are Steal or Scam only. A group Scam uses the same calculation and cap, and takes the money from player companies and nations. World companies keep their balance. Run Fuel, Market Bit, Pack Subsidy, Vault Interest and Badge Rack are hidden and blocked.
- Steal qty = uniform random integer **[10, 20]** (server-side); never reduces victim stock.
- `usable_for_scam_sale` ready for future crawler **change**; `gamberoMissionTargetId` stays null in onboarding (CivicNet Domo is no longer a required step; optional daily only).
- Dev-only `POST /api/h4ck/dev/force-complete` `{ outcome?: "succeeded"|"failed" }` (gated by DEV cheats; 404 in production). UI: **Force succeed** / **Force fail (Interception)** on the active job.

### Verify Gambero (manual)

1. Register → open **UserFaces** → claim nick. Gambero DMs you (`onb.work.01`) and credits **50** for WorkWorkWork.
2. Install **WorkWorkWork**, take any job → Gambero credits ServerHub + first server money, nudges **Store → ServerHub**, then first server node.
3. After the rack: Gambero credits **200**, nudges **H4CK** → Steal on **DunaTheDog** (**10** seconds while tutorial unfinished; normal person Steal floor after `done`) → credits **800** for **BigBlackMarket** → Scam (wallet **10**) → Backup (CivicNet Domo is optional later, not a required step).
4. Re-login: onboarding step stays where you left it (no reset).
5. Smoke: `npm run test:smoke` (includes `gambero`).

## API (this slice)

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/api/work` | Job catalog + NPC employment + player-company role summary |
| `GET` | `/api/work/companies` | `?q=` live name search + best/new rankings + my applications |
| `GET` | `/api/work/employer` | Employee RO desk (company stats + chart series) when employed |
| `POST` | `/api/work/take` | `{ jobId }` — switch/take NPC job (one active) |
| `POST` | `/api/work/quit` | Leave current NPC job |
| `GET` | `/api/bank` | Balance + recent ledger (no auto DEV top-up) |
| `POST` | `/api/bank/dev/top-up` | DEV-only grant **+1_000_000** per call; **404** in production |
| `GET` | `/api/store` | Catalog + install state + money/memory |
| `POST` | `/api/store/install` | `{ appId }` — MoneyBank free; F.I.G.A. free; GlobalNews23 free (Store download); Missions free after the tutorial; Mail free; Amarket free; paid unlocks (WorkWorkWork 50, ServerHub 100, H4CK 200, BigBlackMarket 800, DataCrawlers 10000, Stock&Tonic 25000, Syndicate Coordinator 25000, B.I.T.C.H. 50000, Dead Drop Donut 80000, Entrepeniour 100000, Virus 420000, Antivirus 123000, FakeNewser 5000000, AIHelpers 1000000) |
| `GET` | `/api/serverhub` | Rack status (requires ServerHub installed) |
| `POST` | `/api/serverhub/buy-server` | Disk (memory) L0→1 (first server 1000) |
| `POST` | `/api/serverhub/upgrade` | `{ axis: memory\|power\|speed\|security }` |
| `POST` | `/api/serverhub/backup` | First snapshot free, later 10000; blocked if memory full |
| `GET` | `/api/memory` | Cap / used / full + blocked actions |
| `GET` | `/api/h4ck` | Status: data inventory, targets, active job, memory |
| `POST` | `/api/h4ck/start` | `{ hackType, targetId, targetKind, packetId? }` — `hackType` includes `spy`. Disinformation, Block Services, and Electoral Interference are refused here and start from FakeNewser |
| `GET` | `/api/fakenewser` | FakeNewser status and nation list (requires FakeNewser installed) |
| `POST` | `/api/fakenewser/start` | `{ hackType, targetId, sectorId?, direction? }` — Disinformation, Block Services, or Electoral Interference on a nation |
| `POST` | `/api/fakenewser/cancel` | `{ jobId }` — cancel a running FakeNewser job |
| `POST` | `/api/h4ck/cancel` | `{ jobId }` — cancel own running manual hack (full start-cost refund, release reserved data, no heat); idempotent |
| `POST` | `/api/h4ck/steal-data` | Compat helper → starts Steal data (memory gate) |
| `POST` | `/api/h4ck/start-ai` | Memory gate (prefer `/api/ai-agents`) |
| `POST` | `/api/h4ck/dev/force-complete` | Dev/smoke only (manual job) |
| `GET` | `/api/ai-agents` | Roster + active jobs + constants |
| `GET` | `/api/ai-agents/quote` | `?durationDays=` prepaid run cost |
| `POST` | `/api/ai-agents/buy` | Buy next crawler slot |
| `POST` | `/api/ai-agents/activate` | `{ agentId, durationDays }` prepaid easy Steal |
| `POST` | `/api/ai-agents/stop` | `{ agentId }` idle early |
| `POST` | `/api/ai-agents/notifications` | `{ agentId, enabled }` per-crawler hack alerts |
| `POST` | `/api/ai-agents/upgrade` | `{ agentId }` raise that crawler's Data Yield |
| `GET` | `/api/ai-helpers` | Helper roster, pause, upgrades, constants |
| `GET` | `/api/ai-helpers/targets` | Target search for AIHelpers |
| `POST` | `/api/ai-helpers/buy` | Buy next helper slot |
| `POST` | `/api/ai-helpers/configure` | `{ helperId, hackType, targetKind, targetId, packetQty?, sectorId?, direction? }` idle only |
| `POST` | `/api/ai-helpers/activate` | `{ helperId, durationDays }` prepaid run |
| `POST` | `/api/ai-helpers/stop` | `{ helperId }` stop without refund |
| `POST` | `/api/ai-helpers/upgrade-yield` | `{ helperId }` raise Data Yield at rest |
| `POST` | `/api/ai-helpers/upgrade-pause` | `{ helperId }` shorten pause at rest |
| `GET` | `/api/casyno` | Wallet, shared jackpot, latest winner, rules |
| `POST` | `/api/casyno/spin` | `{ bet }` one spin |
| `GET` | `/api/amarket/shop` | Amarket daily shop stock and prices |
| `POST` | `/api/amarket/shop/buy` | `{ sku }` buy one shared shop piece |
| `POST` | `/api/amarket/pack` | `{ packId }` open a held pack |
| `POST` | `/api/amarket/object/list` | `{ objectKind, objectId, price }` list a pack or server part |
| `POST` | `/api/amarket/object/cancel` | `{ listingId }` cancel own pack or part listing |
| `POST` | `/api/amarket/object/buy` | `{ listingId }` buy a listed pack or part |
| `GET` | `/api/market` | BigBlackMarket status + active listings + bounties + listable data |
| `POST` | `/api/market/list` | `{ packetId, price }` — create 7-day listing with price of at least **1** (data stays in seller memory) |
| `POST` | `/api/market/cancel` | `{ listingId }` — cancel own active listing |
| `POST` | `/api/market/buy-data` | `{ listingId }` — P2P buy (memory + funds gates) |
| `POST` | `/api/market/sell-npc` | `{ packetId }` — NPC buyer 100×qty (requires BigBlackMarket) |
| `POST` | `/api/market/bounty` | `{ subjectKind, subjectId, qty, price }` — post bounty (escrows buyer total) |
| `POST` | `/api/market/bounty/cancel` | `{ bountyId }` — cancel own active bounty (refund escrow) |
| `POST` | `/api/market/bounty/fill` | `{ bountyId }` — fill bounty with held data (all-or-nothing) |
| `GET` | `/api/userfaces/me` | Own profile + muted/blocked nicks |
| `PUT` | `/api/userfaces/me` | `{ nick, bio? }` claim/update |
| `GET` | `/api/userfaces/search?q=` | Nick prefix search |
| `GET` | `/api/userfaces/profile/:nick` | Public profile (intel sealed unless self/spy snapshot) |
| `POST` | `/api/userfaces/spy` | `{ nick }` — start Spy (no held-data gate; no money cost) |
| `GET/POST/DELETE` | `/api/userfaces/friends` | Owner-private one-way friends (`POST { nick }`, `DELETE /:nick`) |
| `GET/POST/DELETE` | `/api/userfaces/targets` | Owner-private attack targets (`POST { nick }`, `DELETE /:nick`) |
| `GET/POST` | `/api/userfaces/conversations` | List / open DM by nick |
| `GET/POST` | `/api/userfaces/conversations/:id/messages` | History / send (HTTP) |
| `POST/DELETE` | `/api/userfaces/mute` | Mute / unmute by nick |
| `POST/DELETE` | `/api/userfaces/block` | Block / unblock by nick |
| `POST` | `/api/userfaces/report` | `{ nick, reason, note?, messageId? }` |
| `GET` | `/api/gambero/onboarding` | Persisted Gambero step + message keys sent |
| `GET` | `/api/missions` | Missions status: daily and weekly jobs with their pack bonus |
| `GET` | `/api/figa` | F.I.G.A. status: best score, leaderboard, next champion prize |
| `POST` | `/api/figa/tutorial-seen` | Mark tutorial seen |
| `POST` | `/api/figa/start` | Start run → `{ runId, runToken, seed }` (one active run per player) |
| `POST` | `/api/figa/submit` | `{ runId, runToken, fightLogs }` : server replay plus wall-clock check; score always on board; champion prize only on a clean new #1 |
| `GET` | `/api/admin/status` | Admin only: game stats (players, money in circulation, …) |
| `GET` | `/api/admin/players` | Admin only: search players (`?q=`) |
| `GET` | `/api/admin/players/:id` | Admin only: player detail (money, apps, recent actions) |
| `POST` | `/api/admin/players/:id/money` | Admin only: `{ amount, memo? }` credit/debit |
| `POST` | `/api/admin/players/:id/unlock-app` | Admin only: `{ appId }` Store catalog unlock |
| `POST` | `/api/admin/players/:id/server-levels` | Admin only: `{ memoryLevel, powerLevel, speedLevel, securityLevel, lootLevel }` absolute ServerHub levels (audited, no money) |
| `POST` | `/api/admin/players/:id/block` / `unblock` | Admin only: block (closes sessions) or unblock |
| `POST` | `/api/admin/players/:id/delete` | Admin only: `{ confirmIdentity, confirmPhrase: "DELETE" }` |
| `WS` | `/ws` | Session cookie auth; `chat.send` / `chat.message` |

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | One-shot: compose + env + install + migrate + API + web (`scripts/dev.sh`) |
| `npm run dev:apps` | API + web only (infra already up) |
| `npm run dev:web` | Vite PWA client |
| `npm run dev:server` | Fastify API (tsx watch) |
| `npm run db:migrate` | Apply SQL migrations (`001`…`091`) |
| `npm run typecheck` | Typecheck all workspaces |
| `npm run build` | Build workspaces |
| `npm run test:smoke` | Work/Money + Store/ServerHub + UserFaces + H4CK + notifications + Gambero |

Production VPS (Docker Compose + Caddy + Postgres/Redis): see [`deploy/README.md`](deploy/README.md).

## Environment

See `.env.example`:

| Variable | Default |
|----------|---------|
| `DATABASE_URL` | `postgres://h4ck:h4ck@localhost:5432/h4ck` |
| `REDIS_URL` | `redis://localhost:6379` |
| `PORT` | `3001` |
| `CORS_ORIGIN` | `http://localhost:5173` |
| `SESSION_SECRET` | change in production |
| `REGISTRATION_MODE` | `invite` or `open`. Default `open` (no one-time code). Set `invite` to require admin codes again. |
| `VITE_API_URL` | empty (use Vite proxy in dev) |

## Account email

New players register with an email address and a password. The game sends a confirmation link, and the player cannot log in until the email is confirmed. The sign-in screen allows the player to request another confirmation email or a password reset link. Both links are single-use. Email confirmation links expire after 24 hours, and password reset links expire after 1 hour. Resetting the password closes all previous sessions. Accounts created before migration 105 can keep signing in without confirming their email.

Set `AUTH_EMAIL_TRANSPORT=local` to save messages as files in `AUTH_EMAIL_LOCAL_DIRECTORY` (default: the `h4ck-account-email` directory in the system temporary directory). This transport is disabled when `NODE_ENV=production`.

Set `AUTH_EMAIL_TRANSPORT=smtp` to send through an SMTP relay. Required values: `AUTH_PUBLIC_URL`, `AUTH_EMAIL_FROM`, `AUTH_SMTP_HOST`, `AUTH_SMTP_PORT` (default 587), `AUTH_SMTP_USER`, and `AUTH_SMTP_PASSWORD`. Production links must use `https`. Keep the SMTP password only in the server environment, never in git.

If the email transport is unavailable, registration and sending account email are unavailable. `AUTH_PUBLIC_URL` sets the public address used in email links (local default: `http://localhost:5173`).
