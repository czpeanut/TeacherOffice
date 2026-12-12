#!/usr/bin/env bash
# 把課頁（pageout）的資料整包搬出 Supabase。只讀取，不修改任何資料。
#
# 需要（放在 repo 根目錄的 .env.local，已 gitignore；不要貼到對話或 commit）：
#   PAGEOUT_DATABASE_URL       Supabase 的 PostgreSQL 連線字串（Settings → Database → Connection string）
#   SUPABASE_URL               例如 https://xxxx.supabase.co
#   SUPABASE_SERVICE_ROLE_KEY  下載私有 bucket 的圖片用
# 需要 pg_dump／psql（版本不低於 Supabase 的 PostgreSQL）、curl。
#
# 產出 OUT 目錄（預設 pageout-export-日期時間）：
#   pageout-data.sql   只有 pageout 的資料（結構由 migrations/ 重建）
#   pageout-full.sql   pageout 完整備份（含 Supabase 專屬的權限函式，僅供存檔）
#   auth-map.csv       teacher.auth_uid 與 email 對照，供新登入系統重新對應
#   assets/            pageout-assets bucket 的全部檔案（依 pageout.asset 清單下載）
#   counts.txt         各資料表筆數，搬完後核對
# 段考題庫（bank_unit／bank_question／bank_grant／bank_meta）可由 OLE-QS 快照與 migration 重建，不匯出資料。
#
# 匯入新資料庫：
#   for f in deploy/pageout/migrations/*.sql; do psql "$NEW_DB" -v ON_ERROR_STOP=1 -f "$f"; done
#   psql "$NEW_DB" -v ON_ERROR_STOP=1 -f OUT/pageout-data.sql
#   再依新環境改寫並套用 policies.sql；把 assets/ 上傳到新的物件儲存。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# 已在環境變數指定資料庫時（例如本機測試）不讀 .env.local，避免誤連正式環境
if [ -z "${PAGEOUT_DATABASE_URL:-}" ] && [ -f "$ROOT/.env.local" ]; then set -a; . "$ROOT/.env.local"; set +a; fi
: "${PAGEOUT_DATABASE_URL:?缺少 PAGEOUT_DATABASE_URL}"
OUT="${1:-pageout-export-$(date +%Y%m%d-%H%M)}"
mkdir -p "$OUT/assets"

echo "匯出資料 → $OUT/pageout-data.sql"
pg_dump "$PAGEOUT_DATABASE_URL" --schema=pageout --data-only --exclude-table=pageout.schema_migrations \
  --exclude-table=pageout.bank_unit --exclude-table=pageout.bank_question --exclude-table=pageout.bank_grant --exclude-table=pageout.bank_meta \
  -f "$OUT/pageout-data.sql"
pg_dump "$PAGEOUT_DATABASE_URL" --schema=pageout --no-owner -f "$OUT/pageout-full.sql"

echo "匯出帳號對照 → $OUT/auth-map.csv"
psql "$PAGEOUT_DATABASE_URL" -X -v ON_ERROR_STOP=1 -c "\copy (
  select t.id as teacher_id, t.auth_uid, t.email, u.email as auth_email
  from pageout.teacher t left join auth.users u on u.id = t.auth_uid
  order by t.created_at) to '$OUT/auth-map.csv' with csv header"

psql "$PAGEOUT_DATABASE_URL" -X -At -v ON_ERROR_STOP=1 -c "
  select 'teacher=' || (select count(*) from pageout.teacher) || E'\n'
      || 'project=' || (select count(*) from pageout.project) || E'\n'
      || 'chapter=' || (select count(*) from pageout.chapter) || E'\n'
      || 'board=' || (select count(*) from pageout.board) || E'\n'
      || 'exam=' || (select count(*) from pageout.exam) || E'\n'
      || 'exam_question=' || (select count(*) from pageout.exam_question) || E'\n'
      || 'bank_item=' || (select count(*) from pageout.bank_item) || E'\n'
      || 'asset=' || (select count(*) from pageout.asset)" > "$OUT/counts.txt"
cat "$OUT/counts.txt"

if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_SERVICE_ROLE_KEY:-}" ]; then
  echo "下載圖片 → $OUT/assets/"
  n=0; fail=0
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    mkdir -p "$OUT/assets/$(dirname "$path")"
    if curl -fsS -o "$OUT/assets/$path" \
         -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
         "$SUPABASE_URL/storage/v1/object/pageout-assets/$path"; then
      n=$((n + 1))
    else
      fail=$((fail + 1)); echo "下載失敗：$path" >&2
    fi
  done < <(psql "$PAGEOUT_DATABASE_URL" -X -At -v ON_ERROR_STOP=1 -c "select path from pageout.asset order by path")
  echo "圖片：成功 $n、失敗 $fail"
  [ "$fail" -eq 0 ] || exit 1
else
  echo "未設定 SUPABASE_URL／SUPABASE_SERVICE_ROLE_KEY，略過圖片下載" >&2
fi

echo "完成：$OUT"
