# Deploy produzione su VPS (Docker)

Pacchetto pronto per una macchina Linux (Ubuntu 22.04/24.04 o equivalente: Hetzner, Contabo, OVH, …) nell’Unione Europea. Stack: Node/Fastify, Postgres 16, Redis 7, Caddy (HTTPS automatico + WebSocket), client web statico.

**Non crea account né spende soldi.** Prima di avviare in pubblico ti servono: un VPS, un dominio (record DNS verso l’IP del VPS), e i valori in `.env.production`.

## Contenuto

| Percorso | Ruolo |
|----------|--------|
| `Dockerfile` | Immagini `server` (API + migrazioni all’avvio) e `web` (Caddy + asset statici) |
| `docker-compose.yml` | Postgres (volume), Redis, server, Caddy |
| `Caddyfile` | HTTPS Let’s Encrypt, proxy `/api` `/health` `/ws`, SPA |
| `.env.production.example` | Tutte le variabili (CORS multi-origine + cookie sessione mobile) |
| `scripts/entrypoint.sh` | Attende Postgres → migrazioni → avvio API |
| `scripts/backup-db.sh` | Dump giornaliero Postgres (gzip + retention) |

Il client web in browser usa **stessa origine** del dominio (Caddy fa da reverse proxy: lascia `VITE_API_URL` vuoto nell’immagine). L’APK Android punta all’URL pubblico in fase di build Capacitor.

## Prerequisiti sul VPS

1. Ubuntu (o Debian) aggiornato, accesso `ssh` come utente con `sudo`.
2. Porte **80** e **443** aperte sul firewall del provider e (se attivo) su `ufw`.
3. Un dominio (es. `play.tuodominio.com`) con record **A** (e opzionale **AAAA**) verso l’IP pubblico del VPS. Propaga DNS **prima** del primo `compose up` (Caddy richiede il dominio raggiungibile per il certificato).
4. Docker Engine + plugin Compose v2.

### Installazione Docker (Ubuntu)

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo \"$VERSION_CODENAME\") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
sudo usermod -aG docker "$USER"
# esci e rientra in SSH, poi:
docker version
docker compose version
```

## Passi di deploy

Esegui sulla macchina di destinazione (o clona e copia la cartella `deploy/` + il monorepo: il build usa il contesto della root del repository).

```bash
# 1) Codice
sudo mkdir -p /opt/h4ck
sudo chown "$USER":"$USER" /opt/h4ck
cd /opt/h4ck
git clone https://github.com/MarcoTonutto/H4CK.git .
git checkout main   # oppure il branch/tag di release che userai

# 2) Ambiente produzione
cp deploy/.env.production.example deploy/.env.production
chmod 600 deploy/.env.production
nano deploy/.env.production
```

Compila almeno:

- `DOMAIN`: hostname pubblico senza schema (`futureh4ck.duckdns.org`). Lista separata da virgole **con spazio dopo la virgola** se tieni anche un fallback (`futureh4ck.duckdns.org, 130-110-17-158.sslip.io`)
- `POSTGRES_PASSWORD`: password forte; allineala in `DATABASE_URL`
- `SESSION_SECRET`: stringa lunga casuale
- `CORS_ORIGIN`: una o più origini `https://…` allineate a `DOMAIN` (niente `localhost` / Capacitor sulla macchina pubblica)
- DuckDNS (opzionale): sul VPS solo, `deploy/.env.duckdns` + cron su `deploy/scripts/duckdns-update.sh` (token mai in git)
- `SESSION_COOKIE_SAME_SITE=lax` e `SESSION_COOKIE_SECURE=1`: cookie di sessione per il sito web. Capacitor non è in questo branch: se torna un’app nativa, `ALLOW_NATIVE_APP_ORIGINS=1` e `SESSION_COOKIE_SAME_SITE=none`
- `TRUST_PROXY=1`: il server è dietro Caddy
- `REGISTRATION_MODE=open`: nuove iscrizioni senza codice monouso (default). Imposta `invite` per richiedere di nuovo i codici admin. Gli account gia esistenti continuano ad accedere senza invito.
- Invio email account: `AUTH_EMAIL_TRANSPORT=smtp`, `AUTH_PUBLIC_URL` con `https`, `AUTH_EMAIL_FROM`, `AUTH_SMTP_HOST`, `AUTH_SMTP_PORT`, `AUTH_SMTP_USER`, `AUTH_SMTP_PASSWORD`. La password SMTP resta solo sul server.

```bash
# 3) Build e avvio
cd /opt/h4ck/deploy
docker compose --env-file .env.production up -d --build

# 4) Verifica
docker compose --env-file .env.production ps
curl -fsS "https://$(grep ^DOMAIN= .env.production | cut -d= -f2 | cut -d, -f1 | tr -d '[:space:]')/health"
# atteso: {"status":"ok"}
```

Log:

```bash
docker compose --env-file .env.production logs -f server
docker compose --env-file .env.production logs -f caddy
```

Aggiornamento successivo:

```bash
cd /opt/h4ck
git pull
cd deploy
docker compose --env-file .env.production up -d --build
```

Le migrazioni SQL partono **automaticamente** a ogni avvio del contenitore `server` (idempotenti).

## Backup giornaliero del database

CHOICE: dump gzip ogni giorno alle **03:15 Europe/Rome**, retention **14 giorni**, abort se restano meno di **2 GB** liberi sul disco. Cron in `deploy/host/h4ck.cron` (installato da `apply-host-hardening.sh`).

```bash
mkdir -p /opt/h4ck/deploy/backups /opt/h4ck/deploy/logs
chmod +x /opt/h4ck/deploy/scripts/backup-db.sh

# Prova a mano
/opt/h4ck/deploy/scripts/backup-db.sh
```

I file finiscono in `deploy/backups/h4ck-YYYYMMDDThhmmssZ.sql.gz`.

### Prova di ripristino (database temporaneo, il mondo live non si tocca)

```bash
/opt/h4ck/deploy/scripts/restore-db-test.sh
# oppure: /opt/h4ck/deploy/scripts/restore-db-test.sh /opt/h4ck/deploy/backups/h4ck-….sql.gz
```

Crea `h4ck_restore_test`, importa il dump, conta gli account, poi **cancella solo** quel database temporaneo.

### Copia fuori dalla macchina (pronta, non attiva)

Serve un servizio scelto da Marco (altro disco, altro cloud, Backblaze, bucket Oracle, un NAS con rsync). Lo script non gira in cron finché `BACKUP_OFFSITE_URI` è vuoto.

```bash
# Esempio rclone (configurare rclone sul host, poi):
BACKUP_OFFSITE_URI=rclone:nome-remote:secchio/h4ck \
  /opt/h4ck/deploy/scripts/backup-offsite.sh

# Esempio rsync su un altro host:
BACKUP_OFFSITE_URI=rsync:utente@host-backup:/dati/h4ck \
  /opt/h4ck/deploy/scripts/backup-offsite.sh
```

Ripristino sul database **live** (ferma il server, solo in disastro):

```bash
gunzip -c deploy/backups/h4ck-YYYYMMDDThhmmssZ.sql.gz \
  | docker compose --env-file .env.production exec -T postgres \
    psql -U h4ck -d h4ck
```

## Monitoraggio minimo (niente servizio a pagamento)

Script: `deploy/scripts/monitor.sh`. Cron ogni 5 minuti. Log: `/opt/h4ck/deploy/logs/monitor.log` (ultima riga anche in `monitor.last`).

Ogni riga: `/health`, percentuale disco, memoria disponibile, carico processore, numero account, account nelle ultime 24 ore, errori 5xx nei log Caddy.

Per Marco, sul server:

```bash
tail -n 20 /opt/h4ck/deploy/logs/monitor.log
cat /opt/h4ck/deploy/logs/monitor.last
# status=ok è normale; status=warn o fail ha reasons=...
```

Soglie CHOICE nello script: disco 80% avviso / 90% errore; memoria disponibile 512 MiB avviso / 256 MiB errore; carico sopra `nproc × 2` avviso; 20 errori 5xx in 5 minuti avviso / 50 errore.

## Hardening host (SSH, filtro pacchetti, fail2ban)

```bash
sudo /opt/h4ck/deploy/scripts/apply-host-hardening.sh
```

Prima di lanciare: tieni aperta una sessione SSH già autenticata. Lo script ricarica `sshd` (non lo riavvia). Poi verifica un **nuovo** login con chiave, e solo dopo chiudi la sessione vecchia.

- SSH: solo chiavi, niente password, niente login root diretto. **Nessun filtro per indirizzo IP** (i worker cambiano origine).
- fail2ban: carcere `sshd`, 5 tentativi in 10 minuti, ban 1 ora (CHOICE).
- Filtro pacchetti host: dall'esterno solo 22, 80, 443 (IPv4 già così; IPv6 allineato dallo script). Postgres e Redis restano sulla rete Docker interna, non pubblicati.
- Docker: tetti memoria/processore e rotazione log nel compose. `daemon.json` è scritto ma Docker **non** viene riavviato dallo script.
- Aggiornamenti di sicurezza automatici: già Ubuntu; CHOICE: **niente riavvio automatico** della macchina.

### Cosa deve fare Marco nella console Oracle

Da questo worker non c'è l'interfaccia Oracle. Nella **Security List** (o Network Security Group) della subnet, ingresso pubblico solo:

- TCP **22** da `0.0.0.0/0` e `::/0` (SSH; non restringere per IP, altrimenti i worker perdono l'accesso)
- TCP **80** da `0.0.0.0/0` e `::/0`
- TCP **443** da `0.0.0.0/0` e `::/0`

Niente 5432, 6379, 3001, 111, 2019. Se vedi regole in più, toglile.

## Rigenerare l’APK Android verso il nuovo indirizzo

Il porting Capacitor vive sul branch `android-porting` (PR 113). Con un backend stabile:

```bash
git fetch origin
git checkout android-porting
# oppure: unisci android-porting in un branch di release dopo che il VPS è online

export VITE_API_URL="https://TUO_DOMINIO"   # stesso DOMAIN del VPS, con https://
export ANDROID_SDK_ROOT=/opt/android-sdk    # adatta al tuo SDK
export PATH="$ANDROID_SDK_ROOT/cmdline-tools/latest/bin:$ANDROID_SDK_ROOT/platform-tools:$PATH"

npm install
npm run android:apk:debug -w @h4ck/mobile
```

APK generato:

`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`

Sul server (`deploy/.env.production`) assicurati che restino:

```bash
CORS_ORIGIN=https://TUO_DOMINIO
SESSION_COOKIE_SAME_SITE=lax
SESSION_COOKIE_SECURE=1
TRUST_PROXY=1
```

Poi `docker compose --env-file .env.production up -d` (riavvia solo `server` se hai cambiato solo env).

Dettagli Capacitor: `apps/mobile/README.md` sul branch Android.

## Cosa deve fornire Marco (prima di spendere)

1. **Scelta hosting VPS in UE** (es. Hetzner Cloud CX22/CX32, o equivalente), regione UE. Per la beta: **2 vCPU e 2 GB RAM + 60 GB SSD bastano** con i default di memoria in `.env.production.example` (heap Node 512 MiB, `shared_buffers` 128 MB, `max_connections` 40, Redis `maxmemory` 128 MB). Preferisci **4 GB** se prevedi spesso più di ~500 giocatori connessi insieme o carico pesante (molti job AI Agents / aziende). Aggiungi **2 GB di swap** sul VPS come rete di sicurezza.
2. **Dominio** (o sottodominio) con DNS gestibile; niente tunnel Cloudflare temporaneo.
3. **Valori secret** generati da voi (`POSTGRES_PASSWORD`, `SESSION_SECRET`): non condividere in chat pubbliche.
4. Decisione se l’APK di debug punta già al dominio definitivo (dopo il primo certificato HTTPS verde).

Questo repository **non** include account provider, carte di credito, né provisioning automatico del VPS.

### Swap consigliato (2 GB host)

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## Limiti noti

- Senza DNS pubblico valido Caddy **non** ottiene il certificato Let’s Encrypt; non usare tunnel temporanei in produzione.
- L’immagine web è baked al build: cambi di `VITE_API_URL` per il browser richiedono rebuild del target `web` (di solito non serve: stessa origine).
- Redis e Postgres espongono porte **solo** sulla rete Docker interna (non pubblicate sull’host).
- Backup: cron host alle 03:15 Europe/Rome; copia fuori dalla macchina solo dopo che Marco imposta `BACKUP_OFFSITE_URI`.
- Hardening SSH, fail2ban, filtro IPv6, monitoraggio e unattended-upgrades: `deploy/scripts/apply-host-hardening.sh`.
- Il branch `android-porting` resta separato: questo pacchetto porta sul `main` solo le variabili CORS/cookie necessarie al server in produzione.

## Verifica locale della configurazione

Dalla root del monorepo (con Docker installato):

```bash
# Validazione compose
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production.example config

# Build immagini (senza pubblicare porte se non hai un DOMAIN reale)
docker build -f deploy/Dockerfile --target server -t h4ck-server:local .
docker build -f deploy/Dockerfile --target web -t h4ck-web:local .
```

Per un dry-run HTTPS serve un dominio reale puntato alla macchina. In assenza di dominio pubblico, valida almeno build + `config` come sopra.

Su un VPS con Docker installato in modo standard (iptables gestito dal demone) la rete bridge tra i servizi del compose funziona senza override. Se in un ambiente ristretto i contenitori non si parlano sulla rete interna, pubblica temporaneamente Postgres/Redis sull’host solo per debug: non farlo in produzione.
