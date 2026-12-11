-- 權限隔離測試：甲、乙兩位老師互相看不到、改不到對方資料。
-- 執行：deploy/pageout/test/run-local.sh（psql -v ON_ERROR_STOP=1）
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
\set B '''bbbbbbbb-0000-4000-8000-000000000002'''

-- 甲老師註冊並建立資料
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :A, true);
insert into pageout.teacher (id, auth_uid, email) values ('t-a', :A::uuid, 'a@example.com');
insert into pageout.project (id, teacher_id, title, meta) values ('p-a', 't-a', '甲的專案', '{}');
insert into pageout.chapter (id, project_id, teacher_id, title, kind, content)
  values ('c1', 'p-a', 't-a', '第一次段考', 'exam', '{"type":"doc"}');
insert into pageout.exam (id, teacher_id, project_id, title, grade, content)
  values ('e-a', 't-a', 'p-a', '七上第一次段考', 7, '{}');
insert into pageout.exam_question (id, exam_id, teacher_id, ord, qtype, source, oleqs_question_id, content)
  values ('q1', 'e-a', 't-a', 1, 'single', 'oleqs', 'Q123', '{}'),
         ('q2', 'e-a', 't-a', 2, 'calc', 'self', null, '{}');
insert into storage.objects (bucket_id, name) values ('pageout-assets', 't-a/img1.png');
commit;

-- 版本號自動遞增
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :A, true);
update pageout.chapter set title = '第一次段考（修）' where id = 'c1' and rev = 1;
do $$ begin
  if (select rev from pageout.chapter where id = 'c1') <> 2 then raise exception 'FAIL: rev 未遞增'; end if;
end $$;
-- 用舊版本號更新應該不會改到任何列（衝突）
do $$ declare n int; begin
  update pageout.chapter set title = 'x' where id = 'c1' and rev = 1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: 舊版本號仍可覆寫'; end if;
end $$;
commit;

-- 乙老師註冊
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :B, true);
insert into pageout.teacher (id, auth_uid, email) values ('t-b', :B::uuid, 'b@example.com');
insert into pageout.project (id, teacher_id, title, meta) values ('p-b', 't-b', '乙的專案', '{}');

-- 看不到甲的任何資料
do $$ begin
  if (select count(*) from pageout.teacher) <> 1 then raise exception 'FAIL: 乙看得到其他老師'; end if;
  if exists (select 1 from pageout.project where id = 'p-a') then raise exception 'FAIL: 乙看得到甲的專案'; end if;
  if exists (select 1 from pageout.chapter) then raise exception 'FAIL: 乙看得到甲的章節'; end if;
  if exists (select 1 from pageout.exam) then raise exception 'FAIL: 乙看得到甲的考卷'; end if;
  if exists (select 1 from pageout.exam_question) then raise exception 'FAIL: 乙看得到甲的題目'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'pageout-assets') then raise exception 'FAIL: 乙看得到甲的圖片'; end if;
end $$;

-- 改不到、刪不到甲的資料
do $$ declare n int; begin
  update pageout.chapter set title = 'hacked' where id = 'c1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: 乙改到甲的章節'; end if;
  delete from pageout.exam where id = 'e-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: 乙刪到甲的考卷'; end if;
end $$;

-- 冒用甲的 teacher_id 寫入：應被拒絕
do $$ begin
  insert into pageout.project (id, teacher_id, title, meta) values ('p-x', 't-a', '冒用', '{}');
  raise exception 'FAIL: 可冒用他人 teacher_id';
exception when insufficient_privilege then null; end $$;

-- 把章節塞進甲的專案：應被拒絕
do $$ begin
  insert into pageout.chapter (id, project_id, teacher_id, title, content) values ('c-x', 'p-a', 't-b', '塞入', '{}');
  raise exception 'FAIL: 可把章節塞進他人專案';
exception when insufficient_privilege then null; end $$;

-- 把題目掛到甲的考卷：應被拒絕
do $$ begin
  insert into pageout.exam_question (id, exam_id, teacher_id, ord, qtype, source, content)
    values ('q-x', 'e-a', 't-b', 1, 'single', 'self', '{}');
  raise exception 'FAIL: 可把題目掛到他人考卷';
exception when insufficient_privilege then null; end $$;

-- 上傳到甲的資料夾：應被拒絕
do $$ begin
  insert into storage.objects (bucket_id, name) values ('pageout-assets', 't-a/evil.png');
  raise exception 'FAIL: 可寫入他人圖片資料夾';
exception when insufficient_privilege then null; end $$;

-- 改自己的 auth_uid 冒充甲：應被拒絕
do $$ begin
  update pageout.teacher set auth_uid = 'aaaaaaaa-0000-4000-8000-000000000001' where id = 't-b';
  raise exception 'FAIL: 可改 auth_uid';
exception when insufficient_privilege or unique_violation then null; end $$;
commit;

-- 未登入（anon）完全不能讀
begin;
set local role anon;
do $$ begin
  perform 1 from pageout.exam;
  raise exception 'FAIL: anon 可讀 pageout';
exception when insufficient_privilege then null; end $$;
commit;

-- 管理者統計（service_role 略過 RLS）：題型分布、OLE-QS 題目使用次數
begin;
set local role service_role;
do $$ begin
  if (select count(*) from pageout.exam_question) <> 2 then raise exception 'FAIL: 管理者統計筆數錯誤'; end if;
  if (select count(*) from pageout.exam_question where oleqs_question_id = 'Q123') <> 1 then
    raise exception 'FAIL: OLE-QS 來源統計錯誤';
  end if;
end $$;
commit;

-- 不得有任何外鍵指向 pageout 以外（可搬出規則）
do $$ begin
  if exists (
    select 1 from pg_constraint c
    join pg_class src on src.oid = c.conrelid join pg_namespace sn on sn.oid = src.relnamespace
    join pg_class dst on dst.oid = c.confrelid join pg_namespace dn on dn.oid = dst.relnamespace
    where c.contype = 'f' and sn.nspname = 'pageout' and dn.nspname <> 'pageout'
  ) then raise exception 'FAIL: pageout 有跨結構外鍵'; end if;
end $$;

select 'ALL PAGEOUT RLS TESTS PASSED' as result;
