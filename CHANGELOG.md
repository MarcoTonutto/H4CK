# Changelog

All notable changes to H4CK / Future Hackers are documented here.
Format: version → date (UTC). Alpha builds are pre-releases.

## [0.1.0-alpha.3] — 2026-12-12

Checkpoint alpha: documents and masters realigned to `main`; product version string bumped (was still `0.1.0-alpha.1` in packages / UI while changelog already listed `0.1.0-alpha.2` design lock).

### Docs / Wiki

- Wiki: explicit Interception bump formula entry (`min + (max - min) x (1 - p)`), bands and Dead Drop Donut already live from shared
- Agent guide: migrations listed through **064**
- Store / project docs live outside git (project store); see `docs/stato-alpha.md` there

### Notable since 0.1.0-alpha.1 (already on main before this tag)

- Dead Drop Donut + dynamic Interception (migration **064**); Amarket; Stock&Tonic; BigBlackMarket Bounty; Parallel Threads; H4CK History + Cancel; F.I.G.A. linear score / imperfect AI; B.I.T.C.H. continuous delete prepaid; Admin CLI; and related Store price moves

## Unreleased

### B.I.T.C.H. continuous delete: new levels, counted in data (2027-01-02)

- Each paid hour removes a whole number of data rolled inside the level range, no longer a number of packets. A larger packet only loses what the roll needs. Data Yield does not change the amount
- Levels stop at 10. Data each hour from level 0 to 10: 0 to 5, 2 to 9, 4 to 15, 6 to 25, 10 to 41, 17 to 69, 28 to 117, 47 to 197, 79 to 333, 134 to 563, 225 to 951
- The hourly price starts at 1 000 and triples each level, up to 59 049 000 at level 10
- The first upgrade costs 100 000 and each further one triples, up to 1 968 300 000 for level 10. These prices are exact, without list rounding
- A BigBlackMarket listing whose packet loses part of its data is cancelled, and the rest stays with the seller. A virus disguised as that data keeps the matching count
- Accounts keep the level they already have. A run already prepaid at turn-on uses the new range of its level. No migration

### Casyno: new odds for normal wins (2027-01-02)

- Three lemons pay 3 times the bet, 1 spin in 12. Three cherries pay 5 times, 1 in 15. Three bells pay 12 times, 1 in 50. Three diamonds pay 50 times, 1 in 500. Three sevens pay 300 times, 1 in 6 000. Each prize includes the bet
- On average normal wins pay back about 97 for every 100 bet, before it was 99
- Jackpot rule, jackpot chance, and stored jackpot stay as they were. No migration

### Casyno: 75 percent of every bet feeds the jackpot (2027-01-01)

- Every spin now adds 75 percent of its bet to the shared jackpot, whether it wins or loses. The other 25 percent is burned. A bet of 100 adds 75 and a bet of 1 000 000 adds 750 000. Before, only 0.75 percent of the bet reached the jackpot
- Normal wins, jackpot chance, and stored jackpot stay as they were. No migration

### Amarket shop and BigBlackMarket phone filters (2026-12-31)

- Each game day the shop puts 4 cards on sale. Parts stay at 6 and virus types stay at 2. Stock, prices, and band weights stay as already decided. Restock stays daily.
- The shop shelf mixes cards, parts, viruses, and special items. The mixed order stays the same until the next restock.
- BigBlackMarket Store and Inventory filters on a phone stay readable, with buttons about 44 pixels tall, full phone width, and English labels. The app stays at most 720 pixels wide on desktop.

### BigBlackMarket: 3D card view in the owned card detail (2026-12-31)

- The owned card detail shows the card in 3D for series cards and ultra rare cards. View card opens the same view above the phone status bar. The strong effect stays on ultra rare cards and does not cover the name or the card data.

### BigBlackMarket: Binder and owned cards in Inventory (2026-12-31)

- Inventory shows only the cards you own. The Binder sits in Inventory and lists each series, including the cards still missing. Missing cards show the name and a blurred preview. Owned cards stay visible in the Binder as they are.
- The Binder cannot be sold, traded, or discarded.

### Amarket: weekly shop prices, assortment, and band chances (2026-12-31)

- Server parts on Amarket now cost 100 000, 500 000, 2 200 000, 10 600 000, and 50 000 000 for levels 1 to 5. Weekly stock of those parts stays as it was.
- Each Monday the shop puts 8 cards on sale. Parts stay at 6 and virus types stay at 2.
- Each shop slot first picks a band, then one remaining item in that band. Cards: common 75 percent, uncommon 20 percent, rare 5 percent. Parts: level 1 39 percent, level 2 29 percent, level 3 19 percent, level 4 10 percent, level 5 3 percent. Viruses: Data Siphon 30 percent, Thin Loot 25 percent, Slow Hack 20 percent, Dull Hack 15 percent, Cash Siphon 10 percent.
- If this week already has a shelf, that shelf stays until Monday. Extra rows from an old full listing are still trimmed to the weekly counts. Prices of parts already on sale follow the new list.

### Amarket: virus prices from creation days (2026-12-31)

- Each virus on the weekly Amarket shop now costs 200 000 money for every creation day of that type. Data Siphon is 600 000, Thin Loot 1 200 000, Slow Hack 1 800 000, Dull Hack 2 400 000, and Cash Siphon 3 000 000. Creation cost, camouflage, Store unlock, stock, and card and part prices stay as they were.

### Virus: longer creation times (2026-12-31)

- Creating a virus now takes 3 days for Data Siphon, 6 days for Thin Loot, 9 days for Slow Hack, 12 days for Dull Hack, and 15 days for Cash Siphon. Cost, effects, and camouflage stay as they were.
- A virus already in creation keeps the end time saved when it started. The new times apply only to creations started after this change.

### Casyno: new wins and fixed jackpot chance (2026-12-30)

- Normal wins, the same at every bet: 2 times the bet in 1 of 8 spins, 5 times in 1 of 25, 20 times in 1 of 160, 100 times in 1 of 800, and 500 times in 1 of 2 000. On average they return 95 of every 100 bet
- The jackpot comes out once in 100 000 spins on average, whatever the bet. It still gets 75 percent of what is left after normal wins, and the winner takes it all
- The prize list in Casyno, the guide, and the Store page show the new chances. Three lemons pay the new 2 times win
- Migration **111** stores the jackpot in ten-thousandths and keeps its value

### Missions: three jobs a day and three a week (2026-12-30)

- Missions has two pages, Daily and Weekly, with **3** jobs each. Secret jobs are removed. Open secret jobs expire and rewards already earned stay.
- Each job pays the full reward: one quarter of the cheapest ServerHub upgrade for a daily job, two thirds for a weekly job.
- Finishing all 3 daily jobs grants a Standard pack. Finishing all 3 weekly jobs grants a Premium pack.
- Daily jobs ask for different actions on different targets. An action repeats only when fewer than 3 are possible. Targets do not repeat within the same week.
- A job already offered for the current day or week stays as the first one, with its reward.
- Migration **110**

### BigBlackMarket: lowest listing price is 1 (2026-12-30)

- Data, card and virus listings now need a price of at least **1**. The server and the app refuse 0.
- Migration **109** withdraws listings already open at 0 and returns each item to its seller. Listings hold no money, so nothing is refunded. Past sales stay in the history.
- Bounties are unchanged and still accept 0.

### Casyno (2026-12-30)

- New free Store app Casyno, available after the tutorial. It is a three reel slot machine. Each press is one spin, with any whole bet from 100 to 1 000 000
- Normal wins pay 5 times the bet in 300 of 5 000 spins, 20 times in 75, 100 times in 10, and 500 times in 1. On average they return 90 of every 100 bet
- Of the rest, 75 percent feeds one shared jackpot and 25 percent leaves the game. The jackpot chance grows with the bet: on average one jackpot for every 1 000 000 000 bet. The winner takes it all and the jackpot starts again from 0
- The latest winner is shown in Casyno and in a GlobalNews23 article. Every spin is in MoneyBank. Only a jackpot sends an alert
- Migration **108**

### BigBlackMarket: purchases at price 0 (2026-12-30)

- Card and virus listings priced at 0 can now be bought. Before, the purchase failed with a server error. No money moves, as for data listings. Missions now also counts these card listings when it offers a daily job.

### Syndicate Coordinator: Badge Rack hidden (2026-12-30)

- Badge Rack is hidden and can no longer be bought, because it had no effect. Levels bought earlier stay stored and are not refunded.

### Syndicate Coordinator: group attacks, upgrades and group Scam (2026-12-30)

- Group attacks can only be Steal or Scam. Hidden port, sabotage, block services, electoral interference and disinformation are hidden and refused, because they applied no effect. Attacks of these types that have not started are cancelled at no cost. One that is already running finishes as before.
- Run Fuel, Market Bit, Pack Subsidy and Vault Interest are hidden and can no longer be bought. Levels bought earlier stay stored and are not refunded.
- A group Scam now uses the same calculation as a personal Scam and takes the money from a player company or a nation. World companies keep their balance. The loot split is unchanged.

### H4CK: new end of the newbie shield (2026-12-30)

- The newbie shield ends when any ServerHub upgrade reaches level 5 or after 14 game days, whichever comes first. Before, it ended at 50 data, at processor level 2 or after 14 game days.
- Held data no longer ends the shield, including data received as a gift or bought.
- Once lost, the shield stays lost. Players who already lost it under the previous rule do not get it back. The end is stored as soon as an upgrade reaches level 5.
- Direct attacks stay blocked, counter-hack stays allowed, and DataCrawlers, AIHelpers, player bots and Missions still skip protected players. The daily Scam limit on new players is unchanged.

### H4CK: daily Scam limit on new players (2026-12-30)

- For the first 14 game days after registration, even after the newbie shield ends, all Scams on a player's wallet together can take at most 25 percent of that player's balance at midnight.
- A Scam that would go over the limit is refused at start. The amount is never reduced. Scams still running on the same player count toward the limit. If a running Scam would go over the limit when it ends, it fails, returns the data and adds no Interception.
- At midnight the count resets and the balance at that moment becomes the new reference. Both values come from the money ledger, so no migration is needed.
- AIHelpers Scams follow the same limit and skip the strike. Missions does not offer a Scam that the limit refuses.
- Steal, viruses, companies, world characters, nations and other attacks are unchanged.

### Stock&Tonic: old price scale and company cash (2026-12-29)

- Player and world companies price their 1 000 000 shares as company value divided by 1 000 000 again. A company with 100 000 000 cash is worth about 100 per share.
- The buyback reserve is gone. Purchases add to company cash and sales are paid from it. A sale the cash does not cover is refused in full, and a sale never takes cash below zero. Founders can spend that cash.
- The listing screen shows how many shares the cash covers and how many you can sell now.
- The price change from a trade is rounded to the nearest whole number, with a minimum price of 1. A trade that would move the price by less than half a point leaves it unchanged.
- Migration 106 moves every reserve back into company cash and rescales saved prices, price history, average cost and trade prices: player titles divided by 1 000, world titles by 100 (minimum 1). Wallets, past trade totals, fees and dividends do not change. Shares bought on the higher scale are not refunded.

### AIHelpers pause upgrades (2026-12-28)

- The first AIHelpers pause upgrade costs 3 000 000. Each later pause upgrade costs three times the previous one, without rounding. Pause length, Data Yield prices, and helper purchase prices stay the same. Helpers that already shortened their pause keep that pause without a refund.

### Account email (2026-12-28)

- The sign-in screen can show or hide the password. New accounts confirm their email before logging in. Players can request a confirmation email again, or a password reset link that lasts 1 hour. Confirmation links last 24 hours. Resetting the password closes earlier sessions. Accounts created before migration 105 keep signing in as before.
- Account email can be sent through SMTP. Local development can still save messages as files.

### AIHelpers purchase prices (2026-12-28)

- The first AIHelpers helper remains free. The second costs 1 000 000, and from the third to the tenth each costs five times the previous one, without rounding. DataCrawlers prices stay the same. Existing helpers stay with their owners without refunds.

### H4CK animations (2026-12-27)

- H4CK shows the same animations as AIHelpers while a hack is running, and a new animation for Hidden Port

### FakeNewser world command look (2026-12-27)

- FakeNewser now looks like a world command board. Job costs, times, and effects stay the same

### AIHelpers (2026-12-26)

- New Store app AIHelpers at 1 000 000. It is not preinstalled. The first helper is free with the app. Later helpers follow the same purchase curve as DataCrawlers, with a separate cap of 10
- Each helper keeps one chosen target and one chosen hack. Hidden Port is not on the helper list. Scam lets the player choose how many data units the helper uses. Disinformation lets the player choose the product and up or down
- A run lasts 1 to 30 days and costs 100 000 per day. The run needs a server and H4CK or FakeNewser for the chosen hack. The first strike starts at once. After an attack ends, the helper waits its full pause, then tries again
- Pause starts at 4 hours at level 0. Six upgrade passages take it to 1 hour. Data Yield starts at level 1 and can rise to 20, with the same quantity and price curve as crawler Data Yield. Accountant and Hub Subsidy apply. Upgrades, target, and hack change only while the helper is idle. Stop does not refund
- If the target cannot be hit, that strike is skipped and the helper retries after the pause. Each attack still pays the start costs already in the game for Sabotage, Block Services, and Electoral Interference. Electoral Interference and Zombie Proxies apply to helper hits
- Migration **102**
- AIHelpers interface is an agent fleet console: roster, duty status, assignment, run length, and upgrades. Prices, times, and rules stay the same
- AIHelpers shows a distinct animation for each hack while a helper is attacking

### DataCrawlers (2026-12-26)

- The AI Agents app is now DataCrawlers. The agents are crawlers. Store price, crawler purchase prices, prepaid days, and the roster cap of 10 stay the same
- A crawler always steals on easy targets. There is no job picker and no risk picker
- A new crawler starts at Data Yield level 1 and can be raised to level 20. Steal quantity uses the same curve as ServerHub Data Yield at that crawler level. ServerHub Data Yield no longer changes crawler loot
- The upgrade price is half the ServerHub Data Yield list price for that passage, then the same list rounding. Accountant and Hub Subsidy apply. The crawler upgrade does not need a server. A crawler run needs a server. Without a server the run does not start. Easy Steal does not fall back to a harder target
- Owned agents become crawlers at level 1, with no refund. A run already in progress lets the job already started finish, then continues as easy Steal until the prepaid time ends
- Migration **101**

### FakeNewser for nation-only jobs (2026-12-26)

- Disinformation, Block Services, and Electoral Interference no longer start from H4CK. They start from FakeNewser after the Store unlock
- FakeNewser Store price is 5 000 000. The app is not preinstalled. Job costs, times, and effects stay the same
- Steal, Scam, and Hidden Port on nations stay in H4CK. Jobs already running keep their current rules
- AI Agents no longer start Disinformation. Steal and Scam stay. Block Services and Electoral Interference were already manual only
- Missions assign Disinformation, Block Services, and Electoral Interference only when FakeNewser is already installed
- FakeNewser can be bought without H4CK. Syndicate Coordinator group attacks on those nation jobs stay as they were

### Virus siphon every 3 hours, scan findings, and removal price (2026-12-26)

- Cash Siphon and Data Siphon run every 3 hours on the game clock, not once per game day. Each run still takes floor of victim money times 0.05, or copies the same quantity as a steal at the Data Yield of the player who camouflaged. Amounts are not split. Slow Hack, Dull Hack, and Thin Loot stay as they were. Loot still goes to the player who camouflaged
- Removing one virus costs the same as an Antivirus scan: half of the cheapest ServerHub upgrade you can buy now, rounded down. Accountant still takes 3 percent off
- If a scan already found viruses and you start another scan, the old findings stay on screen until the new scan finishes
- Migration **100**

### Round upgrade prices, Data Yield 1.84, and Scam curve (2026-12-24)

- Upgrade list prices use the existing formulas, then round: nearest thousand below 100000, three significant figures from 100000, halfway up
- ServerHub Data Yield list price is `floor(10000 × 1.84^(k−1))`, then the same rounding. Steal quantity growth stays 1.32
- Scam take is 0.01 percent at 1 data, 10 percent at 100, 25 percent at 1000, and 50 percent at 100000. Between those amounts the take rises by the same amount for each extra data. Above 100000 it stays 50 percent. With 0 data Scam still does not start. The take stays the floor of the target money times that percent, even when a small balance yields 0

### B.I.T.C.H. home icon (2026-12-23)

- The B.I.T.C.H. icon on the home screen is square, like the other app icons
- Store list and the B.I.T.C.H. product page already showed a square icon

### Virus creation data choice (2026-12-23)

- Creating a virus still costs 5000 data
- The player chooses which free data to use, grouped by target
- Create has search, compact rows, a writable quantity, Use all, and Fill remaining
- Virus type is a compact list so the data rows stay on screen
- The selected total and Create virus stay in a bar at the bottom of Create
- Reserved data, listed data, and data already used by other jobs cannot be chosen
- The chosen quantities must add up to 5000. Data can come from different targets

### BigBlackMarket data and virus images (2026-12-23)

- Data in Store and Inventory uses illustrated dossiers: person, company, and nation
- Uncamouflaged viruses show a USB stick colored by type: Cash Siphon gold, Data Siphon green, Slow Hack blue, Dull Hack gray, Thin Loot orange
- Store USB sticks rotate slowly. Inventory USB sticks stay still. Camouflaged viruses stay a gift
- Inventory detail shows the illustrated dossier and the USB stick larger and still, so the dossier mark and the type color can be read. Inventory list rows stay small.

### Store product pages (2026-12-23)

- Each Store app has a product page with the name, what the app does, the price or Free, Get or Buy, and phone screenshots
- Tap an app in the list to open the page, then go back to the list
- BigBlackMarket screenshots show data dossiers and colored virus USB sticks

### Wiki (2026-12-23)

- Wiki pages explain each app in short everyday sentences
- Search matches every typed word at once, and topic buttons stay easy to tap
- Wiki copy now matches current BigBlackMarket, Virus, card, and Antivirus scan rules
- Wiki percentages are written as the word percent, with no percent sign
- Topic chips on a narrow screen say that the row can be swiped, and the active topic stays in view

### Antivirus scan price (2026-12-23)

- Scan list price is half of the cheapest ServerHub upgrade the player can buy now, rounded down
- Accountant still takes 3 percent off. Hub Subsidy is not used

### BigBlackMarket Store listings (2026-12-23)

- Store shows data, cards, and viruses in one list with the same tile
- Existing All, Data, Cards, and Viruses filters still show one type
- Game cards and player cards share the same tile and card preview
- Card tiles do not show whether the seller is the game or a player

### AI Agents hack notifications (2026-12-22)

- Agent hacks no longer send completion alerts by default
- Each agent has a button to turn notifications on or off for that agent only
- Manual H4CK hack alerts are unchanged

### Steal duration floor (2026-12-22)

- Jobs that use the person duration floor against a player or person NPC now last at least **30** minutes. That includes Steal, and also Spy and Hidden Port because they share the Steal duration curve. Company and nation floors stay **120** minutes. The Gambero tutorial Steal on DunaTheDog stays **10** seconds.

### Gambero tutorial job (2026-12-22)

- The WorkWorkWork tutorial step now completes for any current job, including a job at another player's company

### Missions rewards (2026-12-22)

- Daily Missions pay one quarter of the cheapest next ServerHub upgrade the player can buy now
- Weekly Missions pay two thirds of that same cheapest upgrade, rounded

### Mail (2026-12-22)

- Received mail stays closed until the player opens it. Closed mail shows the sender and the title
- New mail needs a title. Attachments, including money, wait on the mail until the recipient downloads them
- Opening without downloading does not infect. A camouflaged virus infects only on download. A plain virus enters Virus inventory on download
- Download fails if Disk is full or the newbie shield blocks viruses. The attachments stay downloadable after that error
- Mail already in the inbox keeps attachments that were already delivered
- From an opened Inbox mail the recipient can reply with the same compose form
- Compose groups free data of the same subject into one row and uses a slider for the quantity to send

### App icons (2026-12-22)

- Missions, Mail, Dead Drop Donut, Antivirus, and Virus use the new home and Store icons

### Slow Hack and Dull Hack (2026-12-22)

- Slow Hack lengthens hacks launched by the infected player by **10%** per active copy
- Dull Hack lowers success of hacks launched by the infected player by **5** percentage points per active copy
- These viruses no longer change hacks aimed at the infected player

### Missions desktop width (2026-12-22)

- Missions now uses the same **720** pixel desktop column as the other OS apps. Phone stays full stage.

### Desktop width and Mail, Virus, Antivirus look (2026-12-22)

- On desktop every OS app uses the same **720** pixel column. Narrower exceptions are gone. Phone stays full stage
- Mail looks like a mailbox, Virus like a shady payload bench, Antivirus like a late-1990s scanner. Game rules unchanged

### Missions bands and mixed jobs (2026-12-22)

- Daily and weekly-multiple targets use Steal success from **50%** to **80%**, slightly above the server Firewall
- Strong weekly targets use Steal success from **30%** to **50%**. Multiple still means two targets
- The mission week still starts on Monday UTC
- Daily and weekly jobs mix Steal, Scam, and other H4CK actions that make sense for the player and the target. Rewards are unchanged
- Secret jobs still complete Steal steps with a manual Steal

### Missions app and Gambero handoff (2026-12-22)

- New free **Missions** app, opened by Gambero at the end of the tutorial
- Daily, weekly, and secret jobs replace the retired Gambero daily loop
- Weekly challenge proposal is superseded by these Missions
- Gambero is labeled only **Gambero** (the Guide tag is gone)
- Migration **090**

### Mail, Virus, and Antivirus (2026-12-22)

- Mail is free from Store. Players can write and send money, data, collectible cards, and viruses
- Virus Store **420 000**. Five virus types. Creation also costs **5000** data. Camouflage **100 000** for **4** hours
- Antivirus Store **123 000**. Scan costs half the most expensive ServerHub upgrade available now. Removing one virus costs **100 000**
- When a virus finishes crafting, the same Amarket play drop applies: 1 in 50, common 60%, uncommon 35%, rare 5%, and only if Amarket is installed
- Migration **091**

### Syndicate group scam data + NPC company money (2026-12-17)

- Group scam uses every shared packet on the company or nation, up to **1000**, reserved at start and burned on success
- Seeded world companies: available money **5 000 000** to **100 000 000** linear on security **100…320** (migration **087**). Player company cash unchanged. World Stock&Tonic listings rebase onto the new cash curve


### F.I.G.A. imperfect computer foe (2026-12-08)

- Computer foe: random reaction delay, occasional missed openings / bad strikes into your swing; skill scales with consecutive wins in the run up to a cap; level 1 clearly beatable
- All AI knobs are **proposal** constants in `packages/shared/src/figa.ts` (easy to retune); scoring and champion prize unchanged; deterministic with the fight seed

### H4CK donut widget + History origin filter (2026-12-08)

- Home H4CK donuts fill green as each manual hack completes (empty → full); center shows completion percent; accessible label keeps remaining time; donut size shrinks when many Parallel Threads are active
- H4CK History: server-side origin filter (all / manual / AI Agents) plus optional single-agent filter, with correct pagination totals

### Home long-press reorder (2026-12-06)

- Home icon / MoneyBank widget reorder starts only after a **long press** (touch and mouse)
- Edit mode: iPhone-style jiggle, drag on the 4-column grid, exit via **Done** or tap outside; taps do not open apps while editing
- Normal tap still opens; page scroll stays free; `prefers-reduced-motion` skips jiggle and uses an outline highlight

### BigBlackMarket data sale + early unlock (2026-12-06)

- **BigBlackMarket** Store unlock **800** (was 100 000); Gambero funds it in onboarding after first Steal on DunaTheDog
- Data sale removed from H4CK UI / `/api/h4ck/sell-npc`; NPC sale + player listings live in BigBlackMarket (`POST /api/market/sell-npc`)
- NPC buyer still **100×qty**; existing BigBlackMarket installs stay installed

## [0.1.0-alpha.2] — 2026-12-04

### Scam / steal / nations / AI Agents (design lock)

- **Steal** duration ×**2** (`max(floor, 120×Sec/V×2)`)
- **Scam v2:** requires ≥1 packet; log take `1% + 24%×ln(n)/ln(1000)` (n=1..1000 → 1%–25%) of available money; consumes packets on success **including nations**; duration **1–5 min**; **removed** floor 500 and softcap 5k (contradicted 25%)
- **AI Agents** risk pick: easy/mid/hard by manual UI success % on **npc|company|state** (easy ≥80%; mid 50–79%; hard 30–49% + steal &lt;5 days; &lt;30% discarded; raw formula, no steal floor)
- **Steal** success chance: removed former **50%** floor — manual and agents use raw `1/(1+(Sec/(2.3×P))^1.3)` (same as scam/disinfo base)
- **Nations** daily recharge = **23%** of seated company production (not deducted from companies); watermark-locked midnight tick
- **NPC people** money floor **1k–100k** (was 10k); companies still **100k–1M**; deterministic Sec lerp, non-depletable
- **HardenedRack_NPC** (provisional): strongest person NPC — Sec **62** (Firewall axis at server level 10), fixed money **500k** (only person NPC at that balance); migration **024**; sync/scam use id override
- **DunaTheDog**: softest tutorial person NPC — Sec **1**, fixed money **10**, Steal **10s** only while Gambero tutorial is unfinished (after `done`, normal person floor); migration **028**; Gambero first Steal/Scam target
- **AI Agents** pricing: 1st **free**, then **100k×10^(n−2)**; **no** roster max of 10 (overflow soft-cap ~slot 12); run still **1k**/day; **no** yield decay

## [0.1.0-alpha.1] — 2026-12-04

Checkpoint after the **economy FINAL (no leveling)** package and related balance work since `v0.1.0-alpha` (2026-12-01).

### Economy FINAL (#96)

- **Store unlock prices:** ServerHub 500 · GlobalNews23 1 000 · AI Agents **15 000** · B.I.T.C.H. **50 000** · BigBlackMarket **100 000** · Entrepeniour **2 000 000**
- **ServerHub curves:** first combat upgrade base **2200**; CPU/Firewall cost ×**1.82**/level; Bandwidth ×**1.50**/level (Disk curve unchanged)
- **WorkWorkWork NPC salaries (Marco):** Influencer **330** · Software Engineer **420** · Network Technician **470** · Accountant **390** · Crypto Lover **500** / day
- **AI Agents:** buy cost **1k × 5^(n−1)** (1k…1.95B); every agent full steal qty (no yield decay); prepaid runs **1k→30k** (**1k**/day/agent, 24h tick)
- **Sinks:** daily server upkeep `floor(45 × 1.2^avgCombatLevel)`; scam softcap **5 000**/hit; BigBlackMarket **2%+2%** fees; Entrepeniour seat upkeep / extract rules as in README
- Explicitly **out of scope** for this checkpoint: steal diminishing returns, returner / catch-up, wealth tax, base passive income

### Notable since previous alpha tag

- Steal success floor **50%**; Bandwidth growth tuned (#95)
- Scam payout scales with packets held on target; consume on success (#94)
- Flat steal yield **10–20**; NPC sale **100×qty** (#93)
- Disinfo MVP (H4CK + AI Agents) + duration aligned to scam-on-state (#89–#90)
- GlobalNews23 modern nations atlas; AI Agents history / lane polish; Work employee desk; OS wallpaper updates

### Versioning

- Introduces numbered alpha pre-releases (`0.1.0-alpha.N`)
- Pre-bump tip (economy FINAL on main) tagged **`v0.1.0-alpha.0`**
- Prior unnumbered tag **`v0.1.0-alpha`** remains the 2026-12-01 checkpoint

## [0.1.0-alpha] — 2026-12-01

Initial tagged alpha checkpoint (`v0.1.0-alpha`): Gambero onboarding, icons/loaders, offline notifications, and related OS polish through PR #26.
