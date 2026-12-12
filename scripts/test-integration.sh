#!/usr/bin/env bash
# Levanta PostgreSQL para las pruebas de integración y ejecuta la suite.
# Uso:
#   ./scripts/test-integration.sh            -> levanta Postgres con Docker (docker-compose.yml) y corre las pruebas
#   SKIP_DOCKER=1 ./scripts/test-integration.sh -> usa un Postgres ya levantado (TEST_DATABASE_URL o el valor por defecto)
# La base vocapath_test se crea y se migra sola en test/support/global-setup.ts; cada prueba la vacía antes de empezar.
set -euo pipefail
cd "$(dirname "$0")/.."

DB_URL="${TEST_DATABASE_URL:-postgresql://vocapath:vocapath@localhost:5432/vocapath_test}"
LOG_DIR="docs/evidence"
LOG_FILE="$LOG_DIR/integracion-foro08.txt"
mkdir -p "$LOG_DIR"

if [ "${SKIP_DOCKER:-0}" != "1" ]; then
  echo "> docker compose up -d postgres"
  docker compose up -d postgres
fi

echo "> Esperando a PostgreSQL..."
ADMIN_URL="${DB_URL%/*}/postgres"
for i in $(seq 1 30); do
  if pg_isready -d "$ADMIN_URL" >/dev/null 2>&1 || docker compose exec -T postgres pg_isready -U vocapath >/dev/null 2>&1; then
    break
  fi
  sleep 1
  [ "$i" = "30" ] && { echo "PostgreSQL no respondió en 30 s"; exit 1; }
done

echo "> pnpm run test:integration (salida en $LOG_FILE)"
TEST_DATABASE_URL="$DB_URL" pnpm exec vitest run --project integration --reporter=verbose 2>&1 | tee "$LOG_FILE"
