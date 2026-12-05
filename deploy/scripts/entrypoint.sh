#!/bin/sh
set -eu

echo "Waiting for Postgres..."
i=0
while true; do
  if node --input-type=module -e "
import pg from 'pg';
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query('SELECT 1');
  await client.end();
  process.exit(0);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
"; then
    break
  fi
  i=$((i + 1))
  if [ "$i" -ge 60 ]; then
    echo "Postgres did not become ready in time" >&2
    exit 1
  fi
  sleep 2
done
echo "Postgres is ready"

echo "Running database migrations..."
node dist/db/migrate.js

echo "Starting H4CK server..."
exec node dist/index.js
