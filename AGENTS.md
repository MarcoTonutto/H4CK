# Guida per agenti di programmazione, H4CK / Future Hackers

Monorepo TypeScript dell’MMO “OS” alpha (server authoritative).  
Copy interfaccia: **inglese**. Chat di progetto con Marco: **italiano**.  
Nomi app sempre per esteso: ServerHub, GlobalNews23, B.I.T.C.H., DataCrawlers, BigBlackMarket, Entrepeniour, F.I.G.A., Stock&Tonic, Dead Drop Donut, Syndicate Coordinator, Missions, Mail, Virus, Antivirus, FakeNewser, AIHelpers, Casyno, Amarket, Admin.

## Mappa del monorepo

| Percorso | Ruolo |
|----------|--------|
| `packages/shared` | **Verità** per tipi, costanti, prezzi Store, formule di bilanciamento |
| `apps/server` | API Fastify, worker, migrazioni Postgres, prove di fumo |
| `apps/web` | Client React + Vite PWA (shell OS + app) |
| `scripts/dev.sh` | Avvio one-shot (compose / env / install / migrate / API + web) |
| `docker-compose.yml` | Postgres 16 + Redis 7 in sviluppo |
| `README.md` | Avvio, API, numeri di bilanciamento (tenere allineati a shared) |
| `apps/server/src/db/schema.sql` | Forma cumulativa umana del database (non sostituisce le migrazioni) |
| `apps/server/src/db/migrations/` | Storia applicata da `migrate.ts` (`001` inline + `002`…`100`) |

### Dove vivono le cose di gioco

| Dominio | Shared | Server | Database |
|---------|--------|--------|----------|
| **Bersagli** (personaggi non giocanti, aziende seed, nazioni) | `world.ts`, fasce/saldi in `security-bands.ts` | `h4ck/targets.ts`, `h4ck/targetSecurity.ts`, seed in migrazioni `011`/`014`/`024`/`028` | `world_targets` |
| **H4CK** (furto / truffa / spia / porta / sabotaggio / controhack) | `hack.ts`, `hack-types.ts` | `h4ck/` (barrel `service.ts` + moduli sotto), `routes/h4ck.ts` | `hack_jobs`, `data_packets` |
| **FakeNewser** (disinformazione, blocco servizi, interferenza elettorale sulle nazioni) | `fakenewser.ts` (sblocco Store **5 000 000**), costi e tempi restano in `hack.ts` / `disinfo.ts` | `h4ck/fakenewser.ts`, `routes/fakenewser.ts`; avvio interno ancora `startHack` | `hack_jobs` (stessi tipi), `installed_apps` |
| **DataCrawlers** | `ai-agents.ts`, `ai-risk.ts` | barrel `economy/aiAgents.ts` + moduli, `routes/aiAgents.ts` | `ai_agents` (+ `hack_jobs.agent_id`) |
| **AIHelpers** | `ai-helpers.ts` (sblocco Store **1 000 000**) | `economy/aiHelpers.ts`, `routes/aiHelpers.ts` | `ai_helpers` (+ `hack_jobs.helper_id`) |
| **Casyno** (slot machine e montepremi comune) | `casyno.ts` | `economy/casyno.ts`, `routes/casyno.ts` | `casyno_jackpot`, `casyno_jackpot_wins` |
| **B.I.T.C.H.** | prezzi in `store.ts`, tipi in `bitch.ts` | `economy/bitch.ts`, `routes/bitch.ts` | `bitch_settings`, `bitch_holder_snapshots` |
| **Aziende giocatore** (Entrepeniour + WorkWorkWork) | `entrepeniour.ts`, `sectors.ts` | barrel `economy/entrepeniour.ts` + moduli, `routes/entrepeniour.ts`, `routes/work.ts` | `player_companies`, `company_*` |
| **Mercato dati** (BigBlackMarket) | `market.ts` (+ prezzo sblocco in `store.ts`) | `economy/market.ts`, `economy/bounty.ts`, `routes/market.ts` | `market_listings`, `market_bounties` |
| **Nazioni / preferenze prodotto** | `globalnews23.ts`, `disinfo.ts` | `economy/globalnews23.ts`, `nationPrefs.ts`, `nationMoney.ts` | `nation_sector_prefs` (+ stati in `world_targets`) |
| **Store / ServerHub / polizia / memoria** | `store.ts`, `serverhub.ts`, `heat.ts`, `economy.ts` | `economy/store.ts`, `serverhub.ts`, `police.ts`, `memory.ts` | `installed_apps`, `data_backups`, colonne su `player_state` |
| **F.I.G.A.** (duello a un tasto + classifica) | `figa.ts` | `economy/figa.ts`, `routes/figa.ts` | `figa_player`, `figa_meta`, `figa_runs` |
| **Stock&Tonic** (borsa aziende giocatore) | `stock-and-tonic.ts` | `economy/stockAndTonic*.ts`, `routes/stockAndTonic.ts` (+ IPO/dividendi in Entrepeniour) | `stock_listings`, `stock_holdings`, `stock_price_history`, `stock_dividend_history`, `stock_trades` |
| **Amarket** (negozio settimanale gratis: carte, componenti, virus) | `amarket.ts`, `server-components.ts`, `inventory-items.ts` | `economy/amarketShop.ts`, `economy/amarket.ts`, `routes/amarket.ts` | `amarket_shop_*`, `inventory_packs`, `inventory_components` |
| **Carte collezionabili** (Binder, drop, scambi giocatore; dentro BigBlackMarket) | `amarket.ts` | `economy/amarket*.ts`, `routes/amarket.ts` | `amarket_*` |
| **Syndicate Coordinator** (gruppi di hacker) | `syndicate.ts` | `economy/syndicate.ts`, `routes/syndicate.ts` | `syndicates`, `syndicate_*` |
| **Syndicate Coordinator** (roster / cassa / attacchi di gruppo / chat) | `syndicate.ts` | `economy/syndicate*.ts`, `routes/syndicate.ts`, Admin syndicate | `syndicates`, `syndicate_*`, migrazioni `065`/`066`/`069`/`074` |
| **Admin** (solo admin; command line grant/revoke/invite) | `admin.ts` | `economy/admin.ts`, `routes/admin.ts`, `scripts/admin-*.ts` | `accounts.is_admin` / `blocked_at`, `admin_audit_log`, `invite_codes` |
| **Missions** (tre giornaliere e tre settimanali dopo il tutorial) | `missions.ts` | `missions/`, `routes/missions.ts` | `player_missions`, `player_mission_state`, `player_mission_bonuses` |
| **Mail / Virus / Antivirus** | `virus.ts` | `economy/mail.ts`, `economy/virus.ts`, `economy/virusEffects.ts`, `economy/antivirus.ts`, `routes/mail.ts`, `routes/virus.ts`, `routes/antivirus.ts` | `mail_messages`, `viruses`, `virus_infections`, `antivirus_scans` |

Il client **non** ricalcola bilanciamento: mostra ciò che restituisce il server. Non reimplementare curve in `apps/web`.

## `packages/shared` è la verità

- Ogni prezzo, costante e formula di gioco **si legge e si cambia solo in shared** (poi server/web importano).
- `packages/shared/src/index.ts` è solo un **barrel** (`export *` dai moduli sotto); la logica vive nei file di dominio.
- Import server: ESM con **suffisso `.js`** (es. `from "./pool.js"`), coerente con `tsc`.
- Dopo un cambio a shared: `npm run typecheck` e `npm run test:smoke`.

### Mappa moduli dopo la suddivisione

Percorsi relativi a `packages/shared/src/` (tutti re-esportati da `index.ts`):

| File | Contenuto |
|------|-----------|
| `index.ts` | Solo re-export dei moduli sotto |
| `hack.ts` / `hack-types.ts` | Tempi furto/truffa/disinformazione, probabilità di successo, loot, vendita NPC, tipi azione |
| `parallel-threads.ts` | Parallel Threads: costi upgrade (5000 ×5), slot manuali concorrenti |
| `ai-agents.ts` / `ai-risk.ts` | Costi acquisto/corsa crawler; Data Yield del singolo crawler; fascia facile per percentuale di successo |
| `security-bands.ts` | Fasce di sicurezza NPC/azienda, saldi disponibili, HardenedRack, DunaTheDog |
| `store.ts` / `economy.ts` / `market.ts` | Catalogo Store e prezzi app; sconto Accountant; commissioni BigBlackMarket |
| `serverhub.ts` / `heat.ts` / `dead-drop-donut.ts` | Memoria, assi server, upkeep; Interception dinamica (`INTERCEPTION_FAIL_*_MIN/MAX`) + Dead Drop Donut |
| `syndicate.ts` | Syndicate Coordinator: roster, cassa, attacchi di gruppo, upgrade, chat (slot azienda/nazione iniziali provvisori **3** / **5**) |
| `entrepeniour.ts` / `sectors.ts` | Costi azienda/posti, produttività; settori industriali |
| `disinfo.ts` / `globalnews23.ts` / `world.ts` | Drift preferenze; tipi GlobalNews23; nazioni mondo |
| `bitch.ts` / `gambero.ts` / `jobs.ts` / `bank.ts` | Tipi B.I.T.C.H.; Gambero; lavori/stipendio; ledger |
| `figa.ts` | F.I.G.A.: sim duello a un tasto (difesa/colpo/esposto, guardia al 2°), punteggio lineare 100×n + bonus velocità, livelli illimitati (cap tecnico submit), AI logaritmica, premio campione, tipi API |
| `stock-and-tonic.ts` | Stock&Tonic: IPO, fee 2%, prezzo fair/trade/midnight, dividendi, archivio delisting, tipi API |
| `admin.ts` | Admin: tipi API, conferma cancellazione `DELETE`, azioni audit, tipi invito (niente classifica F.I.G.A.) |
| `virus.ts` | Mail, Virus, Antivirus: prezzi Store, creazione, camuffamento, scansione, tipi API |
| `amarket.ts` | Drop, Binder, negozio settimanale Amarket, scambi e tipi API delle carte |
| `server-components.ts` / `inventory-items.ts` | Componenti ServerHub e oggetti inventario pacchetto/componente |
| `fakenewser.ts` | FakeNewser: prezzo Store, tipi di hack solo nazione, tipi API |
| `ai-helpers.ts` | AIHelpers: prezzo Store, pausa, Data Yield, tipi API |
| `casyno.ts` | Casyno: puntate, tabella vincite, montepremi, tipi API |
| `auth.ts` / `os-apps.ts` / `home-layout.ts` / `os-status.ts` / `userfaces.ts` / `notifications.ts` / `money-notifications.ts` / `ws.ts` / `clock.ts` | Auth, catalogo app OS, ordine home + widget, stato OS, UserFaces, notifiche (canali alert/messaggi + copy soldi), WebSocket, orologio |

Server `apps/server/src/h4ck/` (API pubblica stabile via barrel `service.ts`):

| File | Contenuto |
|------|-----------|
| `service.ts` | Re-export pubblici (status, target, vendita, gate AI, pacchetti, …) |
| `jobs.ts` / `outcomes.ts` / `estimates.ts` | Avvio/completamento job; esiti furto/truffa/disinformazione; stime durata/successo |
| `targets.ts` / `targetSecurity.ts` / `playerCompanyTarget.ts` | Risoluzione/lista/ricerca bersagli; livello di sicurezza; aziende giocatore |
| `status.ts` / `sell.ts` / `packets.ts` / `guards.ts` / `aiGate.ts` | Status H4CK; vendita NPC (gate BigBlackMarket); pacchetti; lock/guardie; avvio da DataCrawlers |
| `types.ts` / `newbie.ts` | View job / anteprima attaccante; protezione principiante |

Server `apps/server/src/economy/`: DataCrawlers e Entrepeniour (barrel + pezzi).

| File | Contenuto |
|------|-----------|
| `aiAgents.ts` | Barrel: status/acquisto/attivazione/stop, dispatch/tick, storia, target |
| `aiAgentsOwned.ts` / `aiAgentsDispatch.ts` / `aiAgentsOutcomes.ts` | Possesso e ciclo di vita; dispatch job e tick; loot/storia |
| `aiAgentsTargets.ts` / `aiAgentsTypes.ts` | Scelta bersaglio mondo e range fasce; SQL campi run |
| `entrepeniour.ts` | Barrel: status, board lavoro, azioni azienda, tick, cassa |
| `entrepeniourBoard.ts` / `entrepeniourActions.ts` / `entrepeniourViews.ts` | Status/desk; fondazione/assunzioni; caricamento viste |
| `entrepeniourTicks.ts` / `entrepeniourCash.ts` / `entrepeniourTypes.ts` | Tick produttività/finanza; delta cassa; tipi |

Script utile: `scripts/econ-export/export-econ-constants.ts` esporta costanti shared in JSON.

### Simboli `@deprecated`

La pulizia post-suddivisione ha **rimosso** export `@deprecated` non più usati (fasce AI basate sul livello di sicurezza, tempi hack placeholder, truffa lineare legacy, alias stub app, `STEAL_SUCCESS_CHANCE_FLOOR`, ecc.).  
Restano pochi campi `@deprecated` su risposte API (wire) in `hack.ts` / `entrepeniour.ts` per compatibilità client.  
**Non usarli** in codice nuovo; preferire `hackSuccessChance`, `scamPctFromPackets`, fasce rischio a percentuale di successo.

## Documentazione di design (fuori dal git)

I master di prodotto/bilanciamento vivono nello **store di progetto**, non in questo deposito:

- `docs/project-context.md`
- `docs/sistemi-gioco.md`
- `docs/mondo.md`
- `docs/economia-e-progressione.md`
- `docs/audit-e-roadmap.md`

Numeri nei docs e nel README devono restare allineati a `packages/shared`.  
**Non inventare parametri di design** (prezzi, moltiplicatori, fasce, seed): se manca un valore, chiedere a Marco.

### Simulazioni obsolete

`internal/econ-sim/` e `internal/audit/archive/` nello store possono contenere script Python / note con formule **vecchie** (pavimento 50% furto, fasce Sec-contro-potenza, prezzi agenti storici).  
**Non bilanciare** su quelle simulazioni senza ricontrollare shared + codice server attuali. Audit vivi: `internal/audit/` (vedi `README.md` lì).

## Avvio ambiente

Prerequisiti: Node.js **20+**, Docker (o Postgres/Redis locali con gli URL di `.env.example`).

```bash
npm run dev                 # scripts/dev.sh: .env, compose, install, migrate, API + web
# oppure:
docker compose up -d
cp .env.example .env        # e link apps/server/.env → root .env
npm install
npm run db:migrate
npm run dev:server          # :3001
npm run dev:web             # :5173 — aprire localhost, non 127.0.0.1 (CORS)
```

Flag utili: `SKIP_DOCKER=1`, `SKIP_INSTALL=1`, `SKIP_MIGRATE=1`.  
Variabili: `DATABASE_URL`, `REDIS_URL`, `PORT`, `CORS_ORIGIN`, `SESSION_SECRET`, `REGISTRATION_MODE` (vedi `.env.example`).

## Typecheck e prove di fumo

```bash
npm run typecheck           # tutti i workspace
npm run test:smoke          # suite server (work, store, userfaces, h4ck, …, ai-agents, bitch, disinfo)
npm run build -w @h4ck/web  # se tocchi il client
```

Le prove di fumo richiedono Postgres (e spesso Redis) raggiungibili via `DATABASE_URL` / `REDIS_URL`.  
Prima e dopo un cambiamento rilevante: stessi comandi, stesso esito.

## Lint e format

Tooling di stile **non bloccante** (non collegato a `test` / `typecheck` / CI obbligatoria):

```bash
npm run lint                # ESLint flat config (typescript-eslint recommended, regole aggressive in warning)
npm run lint:fix           # auto-fix ESLint dove possibile
npm run format:check        # Prettier --check su TypeScript/TSX
npm run format              # Prettier --write (solo se si decide una passata di formattazione)
```

Config: `eslint.config.mjs`, `.prettierrc.json`, `.editorconfig`.  
Stile Prettier allineato al codice esistente (virgolette doppie, punto e virgola, `printWidth` 80, trailing comma `all`).  
Non riformattare file di produzione “di passaggio”: una passata `format` è una decisione esplicita.

Database: installazioni fresche solo tramite **migrazioni** (`npm run db:migrate`).  
`schema.sql` è la forma cumulativa da leggere; aggiornarlo quando una migrazione aggiunge tabelle/colonne/indici.

## Convenzioni

1. **Mai abbreviazioni** in commenti, documenti e messaggi di commit rivolti agli umani (“livello di sicurezza”, non “Sec” come nome prodotto; non “BBM” / “GN23” come nome app).
2. **Non inventare parametri di design.**
3. Comportamento di gioco e API pubbliche: non cambiarli di nascosto in un refactor; bug trovati → annotare, non “sistemare” fuori scope.
4. Server ESM + import con suffisso `.js`; TypeScript `strict`; route sottili, logica in `economy/` / `h4ck/` / `gambero/` / `social/`.
5. Export pubblici di shared: mantenere importabili dallo stesso percorso (re-export da `index` se si spezza un modulo).
6. Niente commenti che raccontano il diff; solo il perché serve.

## Flusso git (progetto fino alla beta)

1. Branch dedicato da `main` aggiornato (`git fetch` + checkout).
2. Commit piccoli e chiari; push; aprire PR verso `main`.
3. Prima di unire: rebase su `origin/main`, rilanciare `typecheck` e `test:smoke`.
4. Fino alla beta: **unire la PR senza chiedere permesso** a Marco; poi verificare che `main` sia verde.
5. Conflitti di rebase non banali: mantenere il comportamento di entrambi i lati e rilanciare le prove.
