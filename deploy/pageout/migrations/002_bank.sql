-- 課頁（PageOut）歷屆段考題庫（由 OLE-QS 匯出快照整理，GitHub Actions「Sync OLE-QS bank」寫入）
-- 前端不能直接讀這些表：只能經 policies.sql 的 bank_index／bank_pick／bank_browse 函式，
-- 每次只拿到章節目錄或抽中的題目，並計入每日用量。
-- 本檔只用標準 PostgreSQL 語法。

begin;

-- 章節（依版本章節切分）
create table if not exists pageout.bank_unit (
  id          text primary key,              -- J8-<hash>／S10-<hash>
  lv          text not null check (lv in ('J', 'S')),
  g           smallint not null check (g between 7 and 12),
  s           smallint not null default 0,    -- 學期（國中 1／2；高中 0）
  subj        text not null,
  pub         text not null default '',
  book        text not null default '',
  ch          text not null default '',
  code        text not null,
  title       text not null,
  n           jsonb not null default '{}',    -- 題型 → [基礎, 進階, 挑戰] 題數
  total       integer not null default 0,
  ord         integer not null default 0,     -- 目錄排序
  batch       text not null,                  -- 同步批次；同步完成後刪除舊批次
  updated_at  timestamptz not null default now()
);
create index if not exists bank_unit_grade_idx on pageout.bank_unit (g, ord);

-- 題目（id 沿用 OLE-QS 題目 id）
create table if not exists pageout.bank_question (
  id       text primary key,
  unit_id  text not null references pageout.bank_unit(id) on delete cascade,
  t        text not null check (t in ('single_choice', 'multi_choice', 'fill_in', 'calculation', 'short_answer')),
  l        text not null check (l in ('basic', 'intermediate', 'advanced')),
  src      text not null default '',          -- 出處（例：111 台中五權 八上第1次段考）
  q        text not null,
  o        jsonb,                             -- 選項文字陣列
  a        text not null,
  e        text,
  v        boolean not null default false,    -- 製作端資訊：答案來自原卷答案卷（不回傳前端）
  im       jsonb,                             -- 題幹附圖 [[圖檔鍵, 寬, 高], ...]
  r        double precision not null default random(),  -- 瀏覽用的固定亂序
  batch    text not null
);
create index if not exists bank_question_unit_idx on pageout.bank_question (unit_id, t, l);
create index if not exists bank_question_browse_idx on pageout.bank_question (unit_id, r);

-- 每位老師每日取題數
create table if not exists pageout.bank_usage (
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  day         date not null,
  n           integer not null default 0,
  primary key (teacher_id, day)
);

-- 附圖讀取授權：只有取過該題的老師，在期限內能讀那張圖
create table if not exists pageout.bank_grant (
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  path        text not null,                  -- img/<圖檔鍵>.webp
  granted_at  timestamptz not null default now(),
  primary key (teacher_id, path)
);

-- 題庫設定與快照資訊
create table if not exists pageout.bank_meta (
  k  text primary key,
  v  jsonb not null
);
insert into pageout.bank_meta (k, v) values ('daily_limit', '2000') on conflict (k) do nothing;

insert into pageout.schema_migrations (version) values ('002_bank') on conflict do nothing;

commit;
