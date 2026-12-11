# 課頁雲端帳號與考卷紀錄方案

> 狀態：P0 已套用到 Supabase；P1（登入、同意條款、手動上傳／下載，含圖片抽出）已上線。範圍：Google 登入、考卷與題目上雲、題型統計。
> 資料庫：與 OLE-QS 共用同一個 Supabase 專案（新加坡 ap-southeast-1、Pro 方案、Micro 運算規格）。

## 1. 目標與不做的事

**目標**
1. 老師用 Google 帳號登入，考卷、講義跨裝置保存，換電腦也不會遺失。
2. 集中記錄每位老師出過的考卷，以及每份考卷用了哪些題目、題型、單元、難度、配分。
3. 能統計題型使用情形，並看出哪些 OLE-QS 考古題被拿去出卷。
4. 課頁的資料隨時可以從共用專案整包搬出，搬到獨立的 Supabase 專案或任何 PostgreSQL 都行（見第 3 節）。

**本階段不做**
- 老師之間互相分享題目，以及公開題庫（牽涉授權與審核，另案處理）。
- 板書錄音上雲端：聲音檔大，先留在老師本機。
- 多人即時協作。

## 2. 現況

| 項目 | 課頁（PageOut） | OLE-QS |
|---|---|---|
| 前端 | GitHub Pages 靜態網站（React） | Vercel（Next.js） |
| 資料 | 老師瀏覽器內的 IndexedDB；可匯出 `.lectern` | Supabase PostgreSQL，約 22 萬題 |
| 存取方式 | 無伺服器 | 所有資料表都開了 RLS 但沒有任何規則，只能由伺服器用管理者金鑰存取 |
| 登入 | 無 | 暫時用通行碼，程式註解寫著之後要換成 Supabase 的 Google 登入 |
| 與對方的關係 | 從 GitHub 上的 OLE-QS 題庫檔選題；插入的題目 id 為 `oleqs-<題目id>-<亂數>` | 無 |

Supabase 現況（2026-12-11 截圖）：資料庫 2.2 GB、WAL 1 GB、磁碟用了 43%，CPU 2～9%，記憶體 37～56%，連線 7/60。

## 3. 可搬出設計（硬性規則）

課頁的資料要能隨時整包搬出，不影響 OLE-QS，也不被 OLE-QS 牽制。以下規則每次修改資料庫結構都要遵守：

1. **獨立結構**：課頁所有資料表、函式、檢視都放在 PostgreSQL 的 `pageout` 結構（schema）下，不在 `public` 裡建任何東西，也不修改 OLE-QS 的資料表。
2. **不跨區塊建外鍵**：
   - `pageout` 不對 `public`（OLE-QS）建外鍵。引用 OLE-QS 題目時只存文字 id（`oleqs_question_id`），並把題目內容複製一份存在課頁。OLE-QS 題目被修改或刪除，課頁的考卷照樣完整。
   - 也不對 Supabase 的 `auth.users` 建外鍵。老師身分存在 `pageout.teacher.auth_uid`（uuid）裡。搬家時換登入系統，只要重新對應這一欄。
3. **id 由前端產生**：一律用 UUID（文字）作主鍵，不用遞增序號。好處是搬家、合併時不會撞號，離線新增的資料上線後也能直接寫入。
4. **時間一律 `timestamptz`**：避免時區問題。
5. **結構變更都進版控**：所有 SQL 放在本 repo 的 `deploy/pageout/migrations/NNN_*.sql`，依序套用，不在 Supabase 後台手動改。`pageout.schema_migrations` 資料表記錄已套用的版本。
6. **檔案獨立存放**：圖片放在 Storage 的獨立 bucket `pageout-assets`，路徑為 `<teacher_id>/<asset_id>.<副檔名>`，不和 OLE-QS 的 `assets` bucket 混用。
7. **Supabase 專屬功能集中在一處**：只有 RLS 規則用到 `auth.uid()`，而且都寫在 `deploy/pageout/policies.sql`。搬到其他 PostgreSQL 時只要改寫這個檔案。
8. **前端只透過一個介面存取雲端**：課頁新增 `CloudSync` 介面，Supabase 的呼叫全部放在 `packages/cloud` 裡，編輯器、白板、題庫不直接呼叫 Supabase。換後端只要換掉這個套件。

**搬出流程**（`deploy/pageout/export.sh`；本機測試 `deploy/pageout/test/run-local.sh` 每次都會實際演練）：
1. `pg_dump --schema=pageout --no-owner` 匯出結構與資料。
2. 下載 `pageout-assets` bucket 的全部檔案。
3. 匯出 `auth.users` 中課頁老師的 email 與 uuid 對照表，供新登入系統重新對應。
4. 在新資料庫依序執行 migrations，匯入資料，再套用新環境版本的 `policies.sql`。

## 4. 資料表設計（`pageout` 結構）

```sql
create schema if not exists pageout;

-- 老師（登入身分只靠 auth_uid 對應，不建外鍵到 auth.users）
create table pageout.teacher (
  id            text primary key,            -- UUID
  auth_uid      uuid not null unique,        -- Supabase auth.users.id
  email         text not null,
  display_name  text,
  school        text,
  subjects      text[] not null default '{}',
  consent_at    timestamptz,                 -- 同意使用條款的時間
  consent_ver   text,                        -- 同意的條款版本
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz                  -- 申請刪除帳號
);

-- 專案（對應課頁的 ProjectMeta）
create table pageout.project (
  id          text primary key,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  title       text not null,
  subject     text,
  meta        jsonb not null,                -- 完整 ProjectMeta（含 schemaVersion）
  rev         integer not null default 1,    -- 同步用版本號
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- 章節（講義或考卷內容；考卷就是 examHeader 開頭的章節）
create table pageout.chapter (
  id          text not null,
  project_id  text not null references pageout.project(id) on delete cascade,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  title       text not null,
  kind        text not null default 'handout', -- handout | exam
  content     jsonb not null,                  -- ChapterDoc（圖片已換成 Storage 路徑）
  rev         integer not null default 1,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  primary key (project_id, id)
);

-- 白板（對應 Board）
create table pageout.board (
  id          text not null,
  project_id  text not null references pageout.project(id) on delete cascade,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  content     jsonb not null,
  rev         integer not null default 1,
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  primary key (project_id, id)
);

-- 考卷紀錄：老師每次「定稿」或列印、匯出考卷時寫入一筆快照
create table pageout.exam (
  id            text primary key,
  teacher_id    text not null references pageout.teacher(id) on delete cascade,
  project_id    text,                      -- 來源專案（不建外鍵：專案刪了紀錄仍保留）
  chapter_id    text,
  title         text not null,
  subject       text,
  grade         smallint,                  -- 7–12（含高中）
  exam_kind     text,                      -- 段考 | 小考 | 模擬考 | 複習卷 | 其他
  school_year   smallint,                  -- 民國學年度
  semester      smallint,
  total_score   numeric,
  question_count integer not null default 0,
  content       jsonb not null,            -- 當時的 ChapterDoc 快照
  layout        jsonb,                     -- 版型、紙張設定
  created_at    timestamptz not null default now()
);

-- 考卷中的每一題（存考卷時由前端自動拆出）
create table pageout.exam_question (
  id                 text primary key,
  exam_id            text not null references pageout.exam(id) on delete cascade,
  teacher_id         text not null references pageout.teacher(id) on delete cascade,
  ord                integer not null,          -- 題序
  section_title      text,                      -- 所屬大題
  qtype              text not null,             -- 見第 6 節題型代碼
  group_id           text,                      -- 題組 id（同組多題）
  score              numeric,
  difficulty         text,                      -- easy | medium | hard
  unit_code          text,                      -- 課綱或教科書單元代碼
  tags               text[] not null default '{}',
  source             text not null,             -- self | oleqs | bank（個人題庫）| import（docx 匯入）
  oleqs_question_id  text,                      -- 來自 OLE-QS 時的原題 id（僅文字，不建外鍵）
  stem_text          text,                      -- 純文字題幹，供搜尋
  content            jsonb not null             -- 該題的 exercise 節點
);
create index on pageout.exam_question (teacher_id, qtype);
create index on pageout.exam_question (oleqs_question_id) where oleqs_question_id is not null;

-- 個人題庫（取代目前瀏覽器內的 QuestionBankStore）
create table pageout.bank_item (
  id          text primary key,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  title       text not null,
  subject     text,
  qtype       text,
  tags        text[] not null default '{}',
  source      text not null default 'self',
  oleqs_question_id text,
  content     jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);

-- 圖片等資產的登記（實體檔在 Storage bucket pageout-assets）
create table pageout.asset (
  id          text primary key,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  path        text not null unique,        -- <teacher_id>/<asset_id>.<ext>
  mime        text not null,
  bytes       integer not null,
  sha256      text not null,               -- 同一張圖只存一次
  created_at  timestamptz not null default now()
);

create table pageout.schema_migrations (
  version     text primary key,
  applied_at  timestamptz not null default now()
);
```

列印或匯出考卷時寫入 `exam`；「記錄這份考卷」預設開啟，老師可在設定中關閉。

## 5. 權限規則

- 前端（GitHub Pages）只帶 Supabase 的公開金鑰，以及老師登入後的身分權杖。管理者金鑰絕不出現在課頁。
- `pageout` 每張表都開 RLS，規則一律是「本人才能讀寫」：

```sql
-- deploy/pageout/policies.sql（Supabase 專屬，搬家時改寫此檔）
create or replace function pageout.current_teacher_id() returns text
  language sql stable security definer set search_path = pageout as $$
  select id from pageout.teacher where auth_uid = auth.uid() and deleted_at is null
$$;

alter table pageout.chapter enable row level security;
create policy own_rows on pageout.chapter
  for all using (teacher_id = pageout.current_teacher_id())
  with check (teacher_id = pageout.current_teacher_id());
-- project / board / exam / exam_question / bank_item / asset 同樣寫法
-- teacher 表：只能讀寫 auth_uid = auth.uid() 的那一列
```

- 在 Supabase 的 API 設定把 `pageout` 加進對外開放的結構清單；`public` 維持現狀，OLE-QS 的資料表仍然鎖住。
- Storage `pageout-assets`：只能讀寫路徑以自己 `teacher_id/` 開頭的檔案。
- **管理者統計**：跨老師的統計（題型分布、OLE-QS 題目使用次數）只在後台或伺服器端用管理者權限執行，不開放給前端。

## 6. 題型自動辨識

`exercise` 節點目前沒有題型欄位，存考卷時依內容判斷：

| 代碼 | 判斷依據 |
|---|---|
| `single` 單選 | 含 `choices` 且 `multiple=false` |
| `multiple` 多選 | 含 `choices` 且 `multiple=true` |
| `cloze` 填空 | 含 `cloze` 行內節點 |
| `short` 簡答 | 含 `answerSpace`，且行數 ≤ 3 |
| `calc` 計算／證明 | 含 `answerSpace`，且行數 > 3 |
| `group` 題組 | 外層為 `questionGroup`；其中每一小題另依上述規則判斷，並記下 `group_id` |
| `other` 其他 | 以上皆非 |

同時在 `exercise.attrs` 加上非必填欄位 `qtype`（老師可手動改判）、`unitCode`、`source`、`oleqsId`。這屬於純加法的結構變更，不會影響舊資料。從 OLE-QS 選題插入時直接寫入 `source: 'oleqs'` 與 `oleqsId`。目前的 id 格式 `oleqs-<id>-<亂數>` 作為舊資料的備援解析。

## 7. 同步機制（離線優先）

- **本機仍是主要存放處**：老師照常存進 IndexedDB，上課斷網不受影響。
- **背景同步**：有網路且已登入時，把有變更的專案、章節、白板推上雲端。每筆資料帶 `rev`（版本號）：
  - 雲端版本號等於本機記錄的版本號時，直接覆寫並把版本號加 1。
  - 雲端版本號比較新時，代表另一台裝置改過。這時兩份都保留，請老師選要哪一份，不自動合併，避免內容被覆蓋。
- **圖片**：同步前把內容中的 `data:image/...` 抽出，用 sha256 判斷是否已上傳過，上傳到 Storage 後把節點的 `src` 改成資產路徑。本機仍保留原圖，離線也能顯示。
- **第一次登入**：把本機既有的專案列出來，讓老師勾選要上傳哪些，不自動全部上傳。
- **換裝置**：登入後列出雲端的專案，下載到本機。

## 8. 登入

- 在 Supabase 後台開啟 Google 登入，課頁網址（`https://czpeanut.github.io/TeacherOffice/`）與 OLE-QS 網址都加入允許的重新導向清單。
- Google Cloud 只申請基本範圍（email、profile），不碰老師的雲端硬碟，審核最簡單。
- 第一次登入時建立 `pageout.teacher` 資料，並顯示使用條款與隱私權政策，同意後才能上傳。
- OLE-QS 可之後改用同一套 Google 登入，老師兩邊共用一個帳號。課頁的工作不依賴 OLE-QS 先改。
- Tauri 桌面版用系統瀏覽器完成登入，再透過自訂網址把登入結果帶回 App（第二階段處理）。

## 9. 法務與政策（上線前必備）

1. **使用條款**：說明會保存老師上傳的考卷，並用於「題型統計與服務改善」；著作權仍屬老師所有。條款有版本號，`teacher.consent_ver` 記錄老師同意的版本。
2. **隱私權政策**：說明收集的資料（email、姓名、學校、考卷內容）、用途、存放地點（新加坡）、保存期限，以及如何申請查詢、刪除。依個資法提供刪除帳號功能：標記刪除後 30 天內清除。
3. **不收學生資料**：考卷內不應出現學生姓名或成績，介面上提醒老師。
4. **考古題來源**：OLE-QS 題目每題都附出處，課頁沿用並保留出處欄位。

## 10. 容量與費用

- 考卷內容以文字為主，一份約 50～200 KB。估計 500 位老師、每人 30 份，約 1.5～3 GB，Pro 方案的磁碟會自動擴充，超出 8 GB 的部分另計費（每 GB 約 0.125 美元／月）。
- 圖片走 Storage（Pro 內含 100 GB），並以 sha256 去重。
- 觀察指標：記憶體常態超過 80%，或 OLE-QS 搜尋變慢時，運算規格從 Micro 升到 Small，每月約多 5 美元。
- 課頁走 Supabase 的資料 API，不直接占用資料庫連線數（目前 7/60）。

## 11. 分階段

| 階段 | 內容 | 驗收 |
|---|---|---|
| P0 準備 | 你在 Supabase 開 Google 登入、建 `pageout-assets` bucket；我寫 migrations、policies、搬出腳本 | 在 Supabase 的測試分支（或本機 PostgreSQL）跑過；RLS 測試：甲老師讀不到乙老師的資料 |
| P1 登入與備份（已完成） | `packages/cloud`；登入、同意條款、手動「上傳到雲端／從雲端下載」、刪除雲端資料；圖片抽出存 Storage（原列 P2，提前做） | 換瀏覽器登入能取回專案；斷網不影響編輯 |
| P2 自動同步 | 背景同步（P1 已有版本衝突偵測與圖片抽出） | 兩台裝置交替編輯不遺失資料；資料庫裡沒有 base64 圖片 |
| P3 考卷紀錄 | 定稿或列印時寫入 `exam`、`exam_question`；題型辨識；OLE-QS 來源記錄 | 範例考卷拆題正確；題型統計查詢結果正確 |
| P4 個人題庫上雲 | `bank_item` 取代瀏覽器內的題庫 | 換裝置題庫仍在 |
| P5 統計 | 管理者統計查詢與報表（題型分布、OLE-QS 題目使用次數） | 報表數字與抽樣核對一致 |
| 演練 | 執行搬出腳本，把 `pageout` 搬到一個空的 PostgreSQL | 新環境資料筆數一致、考卷可開啟 |

## 12. 需要你提供或操作的

1. Supabase 後台：Authentication → Providers → Google 啟用，填入 Google OAuth 用戶端 ID 與密鑰，並在 URL Configuration 加入課頁網址。
2. Google Cloud：建立 OAuth 用戶端（網頁應用程式），設定同意畫面（App 名稱「課頁 PageOut」、隱私權政策網址）。
3. 提供 Supabase 專案網址與公開金鑰（anon key）。公開金鑰本來就會放進前端，可以直接給。管理者金鑰（service role）不要貼在對話裡；套用結構變更時改用 Supabase 後台的 SQL Editor，由你執行我準備好的 SQL。
4. 確認使用條款與隱私權政策的內容（我可以先擬草稿）。

## 13. 已定案（2026-12-11）

- 考卷紀錄**預設開啟**：列印或匯出時預設勾選「記錄這份考卷」，老師可在設定中關閉。
- 年級**包含高中**：`grade` 範圍 7–12，與 OLE-QS 國中、高中題庫對應。
- **不設學校層級管理者**：本軟體為老師個人使用，權限只有「老師本人」與「系統管理者（後台統計）」兩種。
