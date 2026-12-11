-- 課頁（PageOut）權限規則：Supabase 專屬
-- 用到 auth.uid()、authenticated／anon／service_role 角色與 storage 結構。
-- 搬到其他 PostgreSQL 時只需改寫本檔（見 docs/CLOUD_PLAN.md 第 3 節）。
-- 可重複執行。

begin;

-- 目前登入老師的 id（security definer：避免 teacher 表的 RLS 自我遞迴）
create or replace function pageout.current_teacher_id() returns text
  language sql stable security definer set search_path = pageout, pg_temp as $$
  select id from pageout.teacher where auth_uid = auth.uid() and deleted_at is null
$$;
revoke all on function pageout.current_teacher_id() from public;
grant execute on function pageout.current_teacher_id() to authenticated;

-- 結構與資料表權限：未登入（anon）完全不可用
revoke all on schema pageout from public, anon;
revoke all on all tables in schema pageout from public, anon;
grant usage on schema pageout to authenticated, service_role;
grant select, insert, update, delete on
  pageout.teacher, pageout.project, pageout.chapter, pageout.board,
  pageout.exam, pageout.exam_question, pageout.bank_item, pageout.asset
  to authenticated;
grant all on all tables in schema pageout to service_role;
-- schema_migrations 只給管理者
revoke all on pageout.schema_migrations from authenticated;

alter table pageout.teacher        enable row level security;
alter table pageout.project        enable row level security;
alter table pageout.chapter        enable row level security;
alter table pageout.board          enable row level security;
alter table pageout.exam           enable row level security;
alter table pageout.exam_question  enable row level security;
alter table pageout.bank_item      enable row level security;
alter table pageout.asset          enable row level security;
alter table pageout.schema_migrations enable row level security;

-- teacher：只能看到、建立、修改自己那一列
drop policy if exists own_teacher on pageout.teacher;
create policy own_teacher on pageout.teacher for all to authenticated
  using (auth_uid = auth.uid())
  with check (auth_uid = auth.uid());

-- 直接屬於老師的資料表
do $$
declare t text;
begin
  foreach t in array array['project', 'exam', 'bank_item', 'asset'] loop
    execute format('drop policy if exists own_rows on pageout.%I', t);
    execute format('create policy own_rows on pageout.%I for all to authenticated
                    using (teacher_id = pageout.current_teacher_id())
                    with check (teacher_id = pageout.current_teacher_id())', t);
  end loop;
end;
$$;

-- 掛在專案底下的資料表：專案也必須是自己的（防止把資料塞進別人的專案）
do $$
declare t text;
begin
  foreach t in array array['chapter', 'board'] loop
    execute format('drop policy if exists own_rows on pageout.%I', t);
    execute format('create policy own_rows on pageout.%I for all to authenticated
                    using (teacher_id = pageout.current_teacher_id())
                    with check (
                      teacher_id = pageout.current_teacher_id()
                      and exists (select 1 from pageout.project p
                                  where p.id = project_id and p.teacher_id = pageout.current_teacher_id())
                    )', t);
  end loop;
end;
$$;

-- 考卷題目：所屬考卷也必須是自己的
drop policy if exists own_rows on pageout.exam_question;
create policy own_rows on pageout.exam_question for all to authenticated
  using (teacher_id = pageout.current_teacher_id())
  with check (
    teacher_id = pageout.current_teacher_id()
    and exists (select 1 from pageout.exam e
                where e.id = exam_id and e.teacher_id = pageout.current_teacher_id())
  );

-- 物件儲存：私有 bucket，只能存取自己 teacher_id 資料夾
insert into storage.buckets (id, name, public)
  values ('pageout-assets', 'pageout-assets', false)
  on conflict (id) do nothing;

drop policy if exists pageout_assets_own on storage.objects;
create policy pageout_assets_own on storage.objects for all to authenticated
  using (bucket_id = 'pageout-assets'
         and (storage.foldername(name))[1] = pageout.current_teacher_id())
  with check (bucket_id = 'pageout-assets'
              and (storage.foldername(name))[1] = pageout.current_teacher_id());

commit;
