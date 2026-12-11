-- 課頁（PageOut）雲端資料：初始結構
-- 可搬出規則（docs/CLOUD_PLAN.md 第 3 節）：
--   * 只在 pageout 結構內建立物件，不修改 public（OLE-QS）。
--   * 不建外鍵到 pageout 以外的資料表（auth.users、OLE-QS 題目皆只存 id）。
--   * 主鍵為前端產生的 UUID 文字；時間一律 timestamptz。
--   * 本檔只用標準 PostgreSQL 語法；Supabase 專屬內容放 policies.sql。

begin;

create schema if not exists pageout;

create table if not exists pageout.schema_migrations (
  version     text primary key,
  applied_at  timestamptz not null default now()
);

-- 老師（登入身分只靠 auth_uid 對應）
create table if not exists pageout.teacher (
  id            text primary key,
  auth_uid      uuid not null unique,
  email         text not null,
  display_name  text,
  school        text,
  subjects      text[] not null default '{}',
  record_exams  boolean not null default true,    -- 「記錄考卷」預設開啟
  consent_at    timestamptz,
  consent_ver   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

-- 專案（ProjectMeta）
create table if not exists pageout.project (
  id          text primary key,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  title       text not null,
  subject     text,
  meta        jsonb not null,
  rev         integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists project_teacher_idx on pageout.project (teacher_id);

-- 章節（講義／考卷內容）
create table if not exists pageout.chapter (
  id          text not null,
  project_id  text not null references pageout.project(id) on delete cascade,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  title       text not null,
  kind        text not null default 'handout' check (kind in ('handout', 'exam')),
  content     jsonb not null,
  rev         integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  primary key (project_id, id)
);
create index if not exists chapter_teacher_idx on pageout.chapter (teacher_id);

-- 白板
create table if not exists pageout.board (
  id          text not null,
  project_id  text not null references pageout.project(id) on delete cascade,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  content     jsonb not null,
  rev         integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  primary key (project_id, id)
);
create index if not exists board_teacher_idx on pageout.board (teacher_id);

-- 考卷紀錄（列印／匯出時的快照；專案刪除後仍保留，故 project_id 不建外鍵）
create table if not exists pageout.exam (
  id              text primary key,
  teacher_id      text not null references pageout.teacher(id) on delete cascade,
  project_id      text,
  chapter_id      text,
  title           text not null,
  subject         text,
  grade           smallint check (grade between 7 and 12),
  exam_kind       text,
  school_year     smallint,
  semester        smallint check (semester in (1, 2)),
  total_score     numeric,
  question_count  integer not null default 0,
  content         jsonb not null,
  layout          jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists exam_teacher_idx on pageout.exam (teacher_id, created_at desc);

-- 考卷中的每一題
create table if not exists pageout.exam_question (
  id                 text primary key,
  exam_id            text not null references pageout.exam(id) on delete cascade,
  teacher_id         text not null references pageout.teacher(id) on delete cascade,
  ord                integer not null,
  section_title      text,
  qtype              text not null
                     check (qtype in ('single', 'multiple', 'cloze', 'short', 'calc', 'group', 'other')),
  group_id           text,
  score              numeric,
  difficulty         text check (difficulty in ('easy', 'medium', 'hard')),
  unit_code          text,
  tags               text[] not null default '{}',
  source             text not null check (source in ('self', 'oleqs', 'bank', 'import')),
  oleqs_question_id  text,
  stem_text          text,
  content            jsonb not null
);
create index if not exists exam_question_exam_idx on pageout.exam_question (exam_id, ord);
create index if not exists exam_question_type_idx on pageout.exam_question (teacher_id, qtype);
create index if not exists exam_question_oleqs_idx on pageout.exam_question (oleqs_question_id)
  where oleqs_question_id is not null;

-- 個人題庫
create table if not exists pageout.bank_item (
  id                 text primary key,
  teacher_id         text not null references pageout.teacher(id) on delete cascade,
  title              text not null,
  subject            text,
  qtype              text,
  tags               text[] not null default '{}',
  source             text not null default 'self' check (source in ('self', 'oleqs', 'bank', 'import')),
  oleqs_question_id  text,
  content            jsonb not null,
  rev                integer not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz
);
create index if not exists bank_item_teacher_idx on pageout.bank_item (teacher_id);

-- 圖片等資產登記（實體檔在物件儲存，路徑 <teacher_id>/<asset_id>.<ext>）
create table if not exists pageout.asset (
  id          text primary key,
  teacher_id  text not null references pageout.teacher(id) on delete cascade,
  path        text not null unique,
  mime        text not null,
  bytes       integer not null check (bytes >= 0),
  sha256      text not null,
  created_at  timestamptz not null default now(),
  unique (teacher_id, sha256)
);

-- 更新時自動押時間並遞增版本號（前端以 rev 做樂觀鎖：update ... where rev = 本機版本）
create or replace function pageout.touch_row() returns trigger
  language plpgsql as $$
begin
  new.updated_at := now();
  if to_jsonb(new) ? 'rev' then
    new := jsonb_populate_record(new, jsonb_build_object('rev', (to_jsonb(old)->>'rev')::int + 1));
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['teacher', 'project', 'chapter', 'board', 'bank_item'] loop
    execute format('drop trigger if exists touch_row on pageout.%I', t);
    execute format('create trigger touch_row before update on pageout.%I
                    for each row execute function pageout.touch_row()', t);
  end loop;
end;
$$;

insert into pageout.schema_migrations (version) values ('001_init') on conflict do nothing;

commit;
