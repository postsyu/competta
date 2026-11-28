#!/usr/bin/env bash
# データベースのテスト：一時的な Postgres を立ち上げ、schema.sql を2回流して（再実行できるか）テストする
# 使い方: scripts/test-db.sh   （PostgreSQL 15 以上が必要。PG_BIN で bin の場所を指定できる）
set -euo pipefail

cd "$(dirname "$0")/.."
PG_BIN="${PG_BIN:-$(pg_config --bindir 2>/dev/null || ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PG_TEST_PORT:-54329}"
cleanup() { "$PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

# root では Postgres を起動できないので、その場合は postgres ユーザーで動かす
RUN=()
if [ "$(id -u)" = "0" ]; then
  chown -R postgres "$WORK"
  RUN=(sudo -u postgres)
fi

"${RUN[@]}" "$PG_BIN/initdb" -D "$WORK/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${RUN[@]}" "$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null

PSQL=(env PGOPTIONS="-c client_min_messages=warning" psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f tests/db/setup.sql
"${PSQL[@]}" -f supabase/schema.sql
"${PSQL[@]}" -f supabase/schema.sql   # 2回目も壊れないこと
"${PSQL[@]}" -f tests/db/test.sql
