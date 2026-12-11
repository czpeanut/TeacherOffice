#!/usr/bin/env bash
# 在拋棄式本機 PostgreSQL 上驗證 pageout 結構與權限規則。
# 需要 PostgreSQL 15+ 的 initdb／pg_ctl／psql（PG_BIN 可指定目錄）。不會連到 Supabase。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v pg_ctl 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/pg_ctl | tail -1)")}"
PORT="${PORT:-55432}"
DATA="$(mktemp -d)"
LOG="$DATA/server.log"

cleanup() {
  "$PG_BIN/pg_ctl" -D "$DATA/db" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$DATA"
}
trap cleanup EXIT

"$PG_BIN/initdb" -D "$DATA/db" -U postgres -A trust --locale=C.UTF-8 -E UTF8 >/dev/null
"$PG_BIN/pg_ctl" -D "$DATA/db" -o "-p $PORT -k $DATA -c listen_addresses=''" -l "$LOG" -w start >/dev/null

export PGOPTIONS="-c client_min_messages=warning"
run() { "$PG_BIN/psql" -h "$DATA" -p "$PORT" -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }

run -f "$HERE/supabase_shim.sql"
for f in "$ROOT"/migrations/*.sql; do
  echo "套用 $(basename "$f")"
  run -f "$f"
  run -f "$f"   # 再跑一次，確認可重複執行
done
run -f "$ROOT/policies.sql"
run -f "$ROOT/policies.sql"
run -f "$HERE/rls_test.sql" | grep -E "PASSED|FAIL"

# 搬出演練：用正式的 export.sh 匯出，在全新的空資料庫先套用 migrations 建結構，再匯入資料。
# 權限規則（policies.sql）屬 Supabase 專屬，搬家後依新環境改寫。
env -u SUPABASE_URL -u SUPABASE_SERVICE_ROLE_KEY \
  PAGEOUT_DATABASE_URL="host=$DATA port=$PORT user=postgres dbname=postgres" \
  "$ROOT/export.sh" "$DATA/out" 2>&1 | sed 's/^/  [export] /'
test -s "$DATA/out/pageout-data.sql" && test -s "$DATA/out/auth-map.csv"
run -c "create database moved"
movedrun() { "$PG_BIN/psql" -h "$DATA" -p "$PORT" -U postgres -d moved -X -q -v ON_ERROR_STOP=1 "$@"; }
for f in "$ROOT"/migrations/*.sql; do movedrun -f "$f"; done
movedrun -f "$DATA/out/pageout-data.sql"
summary() {
  "$PG_BIN/psql" -h "$DATA" -p "$PORT" -U postgres -d "$1" -X -At -v ON_ERROR_STOP=1 -c "
    select (select count(*) from pageout.teacher) || '/' || (select count(*) from pageout.project) || '/'
        || (select count(*) from pageout.chapter) || '/' || (select count(*) from pageout.exam) || '/'
        || (select count(*) from pageout.exam_question)"
}
before="$(summary postgres)"; after="$(summary moved)"
echo "搬出演練 teacher/project/chapter/exam/exam_question：原 $before → 新 $after"
[ "$before" = "$after" ] || { echo "FAIL: 搬出後筆數不一致"; exit 1; }
echo "全部通過"
