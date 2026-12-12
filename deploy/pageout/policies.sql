-- 課頁（PageOut）權限規則：Supabase 專屬
-- 用到 auth.uid()、authenticated／anon／service_role 角色與 storage 結構。
-- 搬到其他 PostgreSQL 時只需改寫本檔（見 docs/CLOUD_PLAN.md 第 3 節）。
-- 可重複執行。

begin;

-- 內測白名單（migrations/003_beta.sql）：登入帳號的 email 必須在名單內
create or replace function pageout.beta_allowed() returns boolean
  language sql stable security definer set search_path = pageout, pg_temp as $$
  select exists (select 1 from pageout.beta_allow a join auth.users u on lower(u.email) = a.email
                 where u.id = auth.uid())
$$;
revoke all on function pageout.beta_allowed() from public, anon;
grant execute on function pageout.beta_allowed() to authenticated;

-- 前端查詢：目前帳號是否開放內測
create or replace function pageout.beta_status() returns boolean
  language sql stable security definer set search_path = pageout, pg_temp as $$
  select pageout.beta_allowed()
$$;
revoke all on function pageout.beta_status() from public, anon;
grant execute on function pageout.beta_status() to authenticated;

alter table pageout.beta_allow enable row level security;
revoke all on pageout.beta_allow from authenticated;

-- 目前登入老師的 id（security definer：避免 teacher 表的 RLS 自我遞迴）；不在白名單時為 null
create or replace function pageout.current_teacher_id() returns text
  language sql stable security definer set search_path = pageout, pg_temp as $$
  select id from pageout.teacher where auth_uid = auth.uid() and deleted_at is null and pageout.beta_allowed()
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
  using (auth_uid = auth.uid() and pageout.beta_allowed())
  with check (auth_uid = auth.uid() and pageout.beta_allowed());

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

-- ---------- 歷屆段考題庫（migrations/002_bank.sql） ----------
-- 資料表本身不開放：只能經下列函式取用，每次只回傳章節目錄或抽中的題目，並計入每日用量。
alter table pageout.bank_unit      enable row level security;
alter table pageout.bank_question  enable row level security;
alter table pageout.bank_usage     enable row level security;
alter table pageout.bank_grant     enable row level security;
alter table pageout.bank_meta      enable row level security;
revoke all on pageout.bank_unit, pageout.bank_question, pageout.bank_usage, pageout.bank_grant, pageout.bank_meta
  from authenticated;

-- 章節中繼資料（不含題目）
create or replace function pageout.bank_unit_json(u pageout.bank_unit) returns jsonb
  language sql immutable as $$
  select jsonb_build_object('id', u.id, 'lv', u.lv, 'g', u.g, 's', u.s, 'subj', u.subj, 'pub', u.pub,
    'book', u.book, 'ch', u.ch, 'code', u.code, 'title', u.title, 'n', u.n, 'total', u.total)
$$;

-- 題目回傳欄位（不含製作端資訊 v）
create or replace function pageout.bank_question_json(q pageout.bank_question) returns jsonb
  language sql immutable as $$
  select jsonb_strip_nulls(jsonb_build_object('id', q.id, 'u', q.unit_id, 't', q.t, 'l', q.l, 'src', q.src,
    'q', q.q, 'o', q.o, 'a', q.a, 'e', q.e, 'im', q.im))
$$;

-- 需登入且已建立老師資料；回傳老師 id
create or replace function pageout.bank_teacher() returns text
  language plpgsql stable security definer set search_path = pageout, pg_temp as $$
declare tid text := pageout.current_teacher_id();
begin
  if not pageout.beta_allowed() then
    raise exception 'beta_not_allowed' using errcode = '42501';
  end if;
  if tid is null then
    raise exception 'bank_login_required' using errcode = '28000';
  end if;
  return tid;
end;
$$;

-- 計入每日用量；超過上限則整筆取消
create or replace function pageout.bank_charge(tid text, cnt integer) returns integer
  language plpgsql security definer set search_path = pageout, pg_temp as $$
declare
  lim integer := coalesce((select (v #>> '{}')::integer from pageout.bank_meta where k = 'daily_limit'), 2000);
  used integer;
begin
  insert into pageout.bank_usage as bu (teacher_id, day, n) values (tid, current_date, cnt)
    on conflict (teacher_id, day) do update set n = bu.n + excluded.n
    returning n into used;
  if used > lim then
    raise exception 'bank_daily_limit' using errcode = '54000', detail = lim::text;
  end if;
  return lim - used;
end;
$$;

-- 授權讀取抽中題目的附圖（48 小時）
create or replace function pageout.bank_grant_images(tid text, questions jsonb) returns void
  language sql security definer set search_path = pageout, pg_temp as $$
  insert into pageout.bank_grant (teacher_id, path, granted_at)
  select distinct tid, 'img/' || (img ->> 0) || '.webp', now()
  from jsonb_array_elements(questions) q, jsonb_array_elements(coalesce(q -> 'im', '[]')) img
  on conflict (teacher_id, path) do update set granted_at = excluded.granted_at
$$;

-- 年級章節目錄
create or replace function pageout.bank_index(p_grade integer) returns jsonb
  language plpgsql stable security definer set search_path = pageout, pg_temp as $$
begin
  perform pageout.bank_teacher();
  return coalesce((select jsonb_agg(pageout.bank_unit_json(u) order by u.ord)
                   from pageout.bank_unit u where u.g = p_grade), '[]');
end;
$$;

-- 組卷抽題：依題型題數在所選章節、難度中隨機抽出
-- p_counts：{"single_choice": 20, ...}；p_excluded：["<章節id>::<題型>", ...]
create or replace function pageout.bank_pick(p_units text[], p_levels text[], p_counts jsonb,
                                             p_excluded text[] default '{}') returns jsonb
  language plpgsql volatile security definer set search_path = pageout, pg_temp as $$
declare
  tid text := pageout.bank_teacher();
  picked jsonb;
  remaining integer;
begin
  if coalesce(cardinality(p_units), 0) = 0 then return jsonb_build_object('units', '[]'::jsonb, 'questions', '[]'::jsonb); end if;
  if cardinality(p_units) > 60 then raise exception 'bank_too_many_units' using errcode = '22023'; end if;
  with req as (
    select key as t, least(greatest((value)::integer, 0), 100) as c from jsonb_each_text(p_counts)
  ), ranked as (
    select bq, row_number() over (partition by bq.t order by random()) as rn, req.c
    from pageout.bank_question bq join req on req.t = bq.t
    where bq.unit_id = any(p_units) and bq.l = any(p_levels)
      and not ((bq.unit_id || '::' || bq.t) = any(coalesce(p_excluded, '{}')))
  )
  select coalesce(jsonb_agg(pageout.bank_question_json(bq)), '[]') into picked from ranked where rn <= c;
  remaining := pageout.bank_charge(tid, jsonb_array_length(picked));
  perform pageout.bank_grant_images(tid, picked);
  return jsonb_build_object(
    'units', coalesce((select jsonb_agg(pageout.bank_unit_json(u)) from pageout.bank_unit u where u.id = any(p_units)), '[]'),
    'questions', picked,
    'remaining', remaining);
end;
$$;

-- 自選題瀏覽：分頁（每頁最多 40 題），可依難度、關鍵字篩選
create or replace function pageout.bank_browse(p_units text[], p_level text default null, p_query text default null,
                                               p_offset integer default 0, p_limit integer default 40) returns jsonb
  language plpgsql volatile security definer set search_path = pageout, pg_temp as $$
declare
  tid text := pageout.bank_teacher();
  pattern text := case when nullif(trim(p_query), '') is null then null
                       else '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%' end;
  total integer;
  page jsonb;
  remaining integer;
begin
  if coalesce(cardinality(p_units), 0) = 0 then return jsonb_build_object('total', 0, 'units', '[]'::jsonb, 'questions', '[]'::jsonb); end if;
  if cardinality(p_units) > 60 then raise exception 'bank_too_many_units' using errcode = '22023'; end if;
  select count(*) into total from pageout.bank_question q
    where q.unit_id = any(p_units) and (p_level is null or q.l = p_level) and (pattern is null or q.q ilike pattern);
  select coalesce(jsonb_agg(pageout.bank_question_json(x.bq) order by x.r, x.id), '[]') into page from (
    select bq, bq.r, bq.id from pageout.bank_question bq
    where bq.unit_id = any(p_units) and (p_level is null or bq.l = p_level) and (pattern is null or bq.q ilike pattern)
    order by bq.r, bq.id
    offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 40)
  ) x;
  remaining := pageout.bank_charge(tid, jsonb_array_length(page));
  perform pageout.bank_grant_images(tid, page);
  return jsonb_build_object(
    'total', total,
    'units', coalesce((select jsonb_agg(pageout.bank_unit_json(u)) from pageout.bank_unit u where u.id = any(p_units)), '[]'),
    'questions', page,
    'remaining', remaining);
end;
$$;

-- 附圖讀取檢查（storage 權限用）
create or replace function pageout.bank_can_read(p_path text) returns boolean
  language sql stable security definer set search_path = pageout, pg_temp as $$
  select exists (select 1 from pageout.bank_grant g
                 where g.teacher_id = pageout.current_teacher_id() and g.path = p_path
                   and g.granted_at > now() - interval '48 hours')
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'bank_unit_json(pageout.bank_unit)', 'bank_question_json(pageout.bank_question)', 'bank_teacher()',
    'bank_charge(text, integer)', 'bank_grant_images(text, jsonb)', 'bank_index(integer)',
    'bank_pick(text[], text[], jsonb, text[])', 'bank_browse(text[], text, text, integer, integer)',
    'bank_can_read(text)'] loop
    execute format('revoke all on function pageout.%s from public, anon', f);
  end loop;
end;
$$;
grant execute on function pageout.bank_index(integer), pageout.bank_pick(text[], text[], jsonb, text[]),
  pageout.bank_browse(text[], text, text, integer, integer), pageout.bank_can_read(text)
  to authenticated;

-- 附圖：私有 bucket；老師只能讀自己取過的題目附圖，寫入只限 service role（同步流程）
insert into storage.buckets (id, name, public)
  values ('pageout-bank', 'pageout-bank', false)
  on conflict (id) do nothing;

drop policy if exists pageout_bank_read on storage.objects;
create policy pageout_bank_read on storage.objects for select to authenticated
  using (bucket_id = 'pageout-bank' and pageout.bank_can_read(name));

commit;
