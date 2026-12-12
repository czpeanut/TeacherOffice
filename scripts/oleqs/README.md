# OLE-QS 段考題庫

課頁的「歷屆段考題」來自 OLE-QS 的匯出快照，整理後存在 Supabase（`pageout.bank_unit`／`bank_question`，附圖在私有 bucket `pageout-bank`）。repo 與網站都不放題目檔。

## 取用方式（前端）

只有登入且同意條款的老師能用，且只能經 `deploy/pageout/policies.sql` 的函式：

| 函式 | 回傳 |
|---|---|
| `bank_index(年級)` | 章節目錄與各題型題數（不含題目） |
| `bank_pick(章節, 難度, 題型題數, 排除)` | 伺服器隨機抽出的題目，只回傳抽中的 |
| `bank_browse(章節, 難度, 關鍵字, 起點, 筆數)` | 自選題分頁，每頁最多 40 題 |

- 每位老師每日取題上限見 `pageout.bank_meta` 的 `daily_limit`（預設 2000；在 SQL Editor 改：`update pageout.bank_meta set v = '3000' where k = 'daily_limit';`）。
- 附圖只有取過該題的老師能在 48 小時內讀取；組卷或插入時轉成 data URL 存進專案，之後離線也能顯示與列印。
- 答案來源（原卷／AI 判讀）只存在資料表的 `v` 欄，不回傳前端。

## 更新題庫

GitHub → Actions → **Sync OLE-QS bank** → Run workflow。流程：OLE-QS 公開快照 → `build-bank.mjs` → `fetch-images.py`（附圖快取在 Actions cache）→ `build-bank.mjs` → `upload-bank.mjs`。

需要的 repo Secrets（Settings → Secrets and variables → Actions，不要貼到對話）：

- `OLEQS_SITE_CODE`：選題網站通行碼，下載附圖用
- `SUPABASE_SERVICE_ROLE_KEY`：寫入題庫用

第一次執行前，先在 Supabase SQL Editor 套用 `deploy/pageout/migrations/002_bank.sql`，再重跑 `deploy/pageout/policies.sql`。

## 本機

```bash
pnpm oleqs:build <OLE-QS 路徑>          # 產出 .oleqs-build/bank 與附圖清單（不進 git）
python3 scripts/oleqs/fetch-images.py   # 需 Pillow 與 .env.local 的 OLEQS_SITE_CODE
pnpm oleqs:build <OLE-QS 路徑>          # 併入有圖的題目
node scripts/oleqs/upload-bank.mjs --dry-run
```

## 收錄規則

排除題組、選項附圖題、缺圖題、品管剔除、爭議答案、非「答案卷／雙模型一致」答案、題幹提到附圖卻沒有圖的題目。
