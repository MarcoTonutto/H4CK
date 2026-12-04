# Guida per agenti di programmazione — H4CK / Future Hackers

Monorepo TypeScript dell’MMO “OS” alpha (server authoritative).  
Copy interfaccia: **inglese**. Chat di progetto con Marco: **italiano**.  
Nomi app sempre per esteso: ServerHub, GlobalNews23, B.I.T.C.H., AI Agents, BigBlackMarket, Entrepeniour.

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
| `apps/server/src/db/migrations/` | Storia applicata da `migrate.ts` (`001` inline + `002`…`024`) |

### Dove vivono le cose di gioco

| Dominio | Shared | Server | Database |
|---------|--------|--------|----------|
| **Bersagli** (personaggi non giocanti, aziende seed, nazioni) | `packages/shared/src/world.ts`, formule in `index.ts` | `h4ck/` (`service.ts`, `targetSecurity.ts`, …), seed in migrazioni `011`/`014`/`024` | `world_targets` |
| **H4CK** (furto / truffa / disinformazione) | `index.ts` (tempi, successo, loot) | `h4ck/`, `routes/h4ck.ts` | `hack_jobs`, `data_packets` |
| **AI Agents** | costi/corsa/fasce rischio in `index.ts` | `economy/aiAgents.ts`, `routes/aiAgents.ts` | `ai_agents` (+ `hack_jobs.agent_id`) |
| **B.I.T.C.H.** | prezzi Store in `index.ts` | `economy/bitch.ts`, `routes/bitch.ts` | `bitch_settings`, `bitch_holder_snapshots` |
| **Aziende giocatore** (Entrepeniour + WorkWorkWork) | `entrepeniour.ts`, `sectors.ts` | `economy/entrepeniour.ts`, `routes/entrepeniour.ts`, `routes/work.ts` | `player_companies`, `company_*` |
| **Mercato dati** (BigBlackMarket) | commissioni / TTL in `index.ts` | `economy/market.ts`, `routes/market.ts` | `market_listings` |
| **Nazioni / preferenze prodotto** | `globalnews23.ts`, `disinfo.ts` | `economy/globalnews23.ts`, `nationPrefs.ts`, `nationMoney.ts` | `nation_sector_prefs` (+ stati in `world_targets`) |
| **Store / ServerHub / polizia / memoria** | cataloghi e curve in `index.ts` | `economy/store.ts`, `serverhub.ts`, `police.ts`, `memory.ts` | `installed_apps`, `data_backups`, colonne su `player_state` |

Il client **non** ricalcola bilanciamento: mostra ciò che restituisce il server. Non reimplementare curve in `apps/web`.

## `packages/shared` è la verità

- Ogni prezzo, costante e formula di gioco **si legge e si cambia solo in shared** (poi server/web importano).
- Moduli utili oltre `index.ts`: `world.ts`, `entrepeniour.ts`, `disinfo.ts`, `globalnews23.ts`, `sectors.ts`.
- Import server: ESM con **suffisso `.js`** (es. `from "./pool.js"`), coerente con `tsc`.
- Dopo un cambio a shared: `npm run typecheck` e `npm run test:smoke`.

### Simboli `@deprecated`

In shared restano molti export marcati `@deprecated` (pavimento furto, fasce sicurezza legacy, truffa lineare, alias OS, ecc.).  
**Non usarli** in codice nuovo: seguire il simbolo indicato nel commento (es. `hackSuccessChance` grezzo, `scamPctFromPackets`, fasce rischio a percentuale di successo).  
Non rimuoverli in un refactor finché esistono import legacy.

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
Variabili: `DATABASE_URL`, `REDIS_URL`, `PORT`, `CORS_ORIGIN`, `SESSION_SECRET` (vedi `.env.example`).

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
