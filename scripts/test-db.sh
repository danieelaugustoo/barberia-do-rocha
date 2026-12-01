#!/usr/bin/env bash
# Postgres de teste local na porta 54329 (sem Docker). Uso: scripts/test-db.sh [start|stop]
# Na nuvem o script roda como root, então o initdb/pg_ctl rodam como o usuário `postgres`.
set -euo pipefail

PORT=54329
DB=barbearia_test
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/.pgdata"
BIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"

as_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
running() { as_pg "$BIN/pg_isready" -q -h 127.0.0.1 -p "$PORT"; }

case "${1:-start}" in
  stop)
    [ -d "$DATA" ] && as_pg "$BIN/pg_ctl" -D "$DATA" stop -m fast || true
    ;;
  start)
    if [ ! -d "$DATA" ]; then
      mkdir -p "$DATA"
      [ "$(id -u)" = 0 ] && chown postgres:postgres "$DATA"
      as_pg "$BIN/initdb" -D "$DATA" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
    fi
    if ! running; then
      as_pg "$BIN/pg_ctl" -D "$DATA" -l "$DATA/server.log" -w \
        -o "-p $PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=$DATA" start >/dev/null
    fi
    if ! as_pg "$BIN/psql" -h 127.0.0.1 -p "$PORT" -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$DB'" | grep -q 1; then
      as_pg "$BIN/createdb" -h 127.0.0.1 -p "$PORT" -U postgres "$DB"
    fi
    echo "postgres://postgres@127.0.0.1:$PORT/$DB"
    ;;
  *) echo "uso: $0 [start|stop]" >&2; exit 2 ;;
esac
