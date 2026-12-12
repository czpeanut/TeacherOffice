-- 課頁（PageOut）內測白名單：只有名單內的 Google 帳號能使用雲端功能（備份、段考題庫）
-- 名單只能由專案擁有者在 SQL Editor 維護：
--   insert into pageout.beta_allow (email, note) values ('someone@example.com', '某校數學老師');
--   delete from pageout.beta_allow where email = 'someone@example.com';
-- 本檔只用標準 PostgreSQL 語法。

begin;

create table if not exists pageout.beta_allow (
  email       text primary key check (email = lower(trim(email))),
  note        text,
  created_at  timestamptz not null default now()
);

-- 啟用白名單前已註冊的帳號保留使用資格
insert into pageout.beta_allow (email, note)
  select distinct lower(trim(email)), '白名單啟用前已註冊' from pageout.teacher where deleted_at is null
  on conflict (email) do nothing;

insert into pageout.schema_migrations (version) values ('003_beta') on conflict do nothing;

commit;
