# econ-export

Esporta le costanti economiche di `@h4ck/shared` in JSON per gli strumenti di simulazione (`internal/econ-sim` nello store del progetto).

## Uso

Dal root del monorepo:

```bash
npx tsx scripts/econ-export/export-econ-constants.ts
npx tsx scripts/econ-export/export-econ-constants.ts /path/to/shared_econ.json
```

Il file generato è la source of truth per i mirror Python: non modificare a mano i numeri nelle sim.
