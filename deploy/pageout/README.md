# 課頁雲端資料（pageout）

與 OLE-QS 共用 Supabase 專案，但課頁的資料全部在 PostgreSQL 的 `pageout` 結構與 `pageout-assets` bucket，隨時可整包搬出。設計與規則見 `docs/CLOUD_PLAN.md`。

## 檔案

| 檔案 | 內容 | 可攜性 |
|---|---|---|
| `migrations/NNN_*.sql` | 資料表、索引、觸發器；依編號順序套用，可重複執行 | 標準 PostgreSQL |
| `policies.sql` | 權限規則（RLS）、角色授權、bucket 與儲存權限 | Supabase 專屬；搬家時改寫此檔 |
| `export.sh` | 搬出：資料、帳號對照、圖片、筆數 | 只讀 |
| `test/run-local.sh` | 在拋棄式本機 PostgreSQL 驗證結構、權限隔離與搬出流程 | 不連 Supabase |

## 套用到 Supabase（由專案擁有者在後台操作）

1. Supabase 後台 → SQL Editor，依序貼上並執行 `migrations/` 下尚未套用的檔案。已套用的版本可查：`select * from pageout.schema_migrations;`
2. 再執行一次 `policies.sql`。每次新增資料表後也要重跑一次。
3. Settings → API → Exposed schemas：加入 `pageout`。`public` 不變，OLE-QS 的資料表仍維持鎖定。
4. 套用後抽查：在 SQL Editor 執行 `select tablename, rowsecurity from pg_tables where schemaname = 'pageout';`，每列的 `rowsecurity` 都應為 `true`。

## 規則

- 不修改 `public`（OLE-QS）的任何物件；不建外鍵到 `pageout` 以外。
- 結構變更只能新增 migration 檔，不改已套用的檔案，也不在後台手動改結構。
- 前端只使用 anon key。service role key 只放 `.env.local`，不 commit、不貼到對話。
- 修改 migrations 或 policies 後，先跑 `deploy/pageout/test/run-local.sh` 全部通過再套用。PostgreSQL 不能以 root 執行，需要時用 `su postgres` 執行。

## Edge Function：`ai-plan`（一句話 AI 組卷／出講義）

前端會透過 Supabase Edge Function `functions/ai-plan/index.ts` 呼叫 Gemini API（預設 `gemini-2.5-flash-lite`），並驗證登入者與 `pageout.beta_allow` 白名單。部署指令：

```bash
supabase secrets set GEMINI_API_KEY="你的_GEMINI_API_KEY"
supabase functions deploy ai-plan --project-ref mpzegiilyxlluctqqunm
```

若尚未部署 Edge Function 或離線使用，前端會自動切換為「本機關鍵字解析（備援模式）」，仍可走完規格確認卡與組卷流程。

