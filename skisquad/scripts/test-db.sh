#!/usr/bin/env bash
# Uruchamia testy bazy (RLS, ranking, współbieżność) na tymczasowym PostgreSQL. Własny serwer: TEST_DATABASE_URL=...
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${TEST_DATABASE_URL:-}" ]; then
  BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$BIN" ] || BIN=$(dirname "$(command -v initdb)")
  D=$(mktemp -d); RUN=(env); if [ "$(id -u)" = 0 ]; then chown postgres "$D"; RUN=(runuser -u postgres --); fi
  "${RUN[@]}" "$BIN/initdb" -D "$D/data" -A trust -U postgres >/dev/null
  "${RUN[@]}" "$BIN/pg_ctl" -D "$D/data" -w -o "-p 54999 -k $D -c listen_addresses=127.0.0.1 -c fsync=off" -l "$D/log" start >/dev/null
  trap '"${RUN[@]}" "$BIN/pg_ctl" -D "$D/data" -m immediate stop >/dev/null; rm -rf "$D"' EXIT
  export TEST_DATABASE_URL=postgres://postgres@127.0.0.1:54999/postgres
fi
npx vitest run tests/db "$@"
