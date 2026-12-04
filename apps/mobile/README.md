# Porting Android con Capacitor

Questa cartella incapsula `apps/web` in una applicazione Android nativa senza riscrivere il gioco.

## Prerequisiti

- Java Development Kit installato.
- Android Software Development Kit installato e variabile `ANDROID_SDK_ROOT` impostata.
- Dipendenze del monorepo installate con `npm install` dalla root.

## Compilazione del pacchetto Android di debug

1. Imposta l'indirizzo del server raggiungibile dal telefono:

   ```bash
   export VITE_API_URL="https://tuo-server-pubblico.example.com"
   ```

2. Dalla root del repository esegui:

   ```bash
   export ANDROID_SDK_ROOT=/opt/android-sdk
   export PATH=$ANDROID_SDK_ROOT/cmdline-tools/latest/bin:$ANDROID_SDK_ROOT/platform-tools:$PATH
   npm run android:apk:debug -w @h4ck/mobile
   ```

3. Il file generato è:

   `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`

## Installazione sul telefono

1. Copia `app-debug.apk` sul telefono.
2. Abilita l'installazione da origini sconosciute per il browser o file manager usato.
3. Apri il file e conferma installazione.

## Configurazione server per sessioni da Android WebView

Per sessioni cookie cross-origin da app mobile, in genere serve:

```bash
CORS_ORIGIN=http://localhost:5173,http://localhost,https://localhost,capacitor://localhost
SESSION_COOKIE_SAME_SITE=none
SESSION_COOKIE_SECURE=1
```

Se usi solo Hyper Text Transfer Protocol senza cifratura in ambiente di test, la app supporta cleartext traffic.
