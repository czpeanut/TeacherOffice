-- 權限隔離測試：甲、乙兩位老師互相看不到、改不到對方資料。
-- 執行：deploy/pageout/test/run-local.sh（psql -v ON_ERROR_STOP=1）
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
\set B '''bbbbbbbb-0000-4000-8000-000000000002'''

-- 內測白名單：甲、乙在名單內，丙不在
\set C '''cccccccc-0000-4000-8000-000000000003'''
insert into auth.users (id, email) values
  (:A::uuid, 'A@example.com'), (:B::uuid, 'b@example.com'), (:C::uuid, 'c@example.com');
insert into pageout.beta_allow (email) values ('a@example.com'), ('b@example.com');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :C, true);
do $$ begin
  if pageout.beta_status() then raise exception 'FAIL: 名單外帳號 beta_status 為 true'; end if;
  begin
    insert into pageout.teacher (id, auth_uid, email) values ('t-c', 'cccccccc-0000-4000-8000-000000000003', 'c@example.com');
    raise exception 'FAIL: 名單外帳號可建立老師資料';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from pageout.beta_allow;
    raise exception 'FAIL: 可讀白名單';
  exception when insufficient_privilege then null; end;
end $$;
commit;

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

-- ---------- 段考題庫：只能經函式取用 ----------
begin;
set local role service_role;
insert into pageout.bank_unit (id, lv, g, s, subj, pub, code, title, n, total, ord, batch)
  values ('J8-u1', 'J', 8, 1, 'math', '翰林', '1-1', '乘法公式', '{"single_choice":[3,0,0]}', 4, 1, 'b1'),
         ('S10-u2', 'S', 10, 0, 'math', '', 'MA-1', '數與式', '{}', 0, 1, 'b1');
insert into pageout.bank_question (id, unit_id, t, l, src, q, o, a, v, im, batch) values
  ('q-1', 'J8-u1', 'single_choice', 'basic', '111 甲校', '題一 50%', '["(A) 1","(B) 2"]', '(A)', true, null, 'b1'),
  ('q-2', 'J8-u1', 'single_choice', 'basic', '111 甲校', '題二', '["(A) 1","(B) 2"]', '(B)', false, '[["k2",200,100]]', 'b1'),
  ('q-3', 'J8-u1', 'single_choice', 'basic', '112 乙校', '題三', '["(A) 1","(B) 2"]', '(A)', false, null, 'b1'),
  ('q-4', 'J8-u1', 'fill_in', 'basic', '112 乙校', '題四', null, '3', false, null, 'b1');
insert into storage.objects (bucket_id, name) values ('pageout-bank', 'img/k2.webp');
commit;

-- 甲老師：目錄、抽題、瀏覽
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :A, true);
do $$ declare r jsonb; begin
  -- 不能直接讀表
  begin
    perform 1 from pageout.bank_question;
    raise exception 'FAIL: 可直接讀題庫表';
  exception when insufficient_privilege then null; end;
  r := pageout.bank_index(8);
  if jsonb_array_length(r) <> 1 or r -> 0 ->> 'code' <> '1-1' then raise exception 'FAIL: bank_index %', r; end if;
  if r -> 0 ? 'batch' then raise exception 'FAIL: 目錄外露 batch'; end if;

  r := pageout.bank_pick(array['J8-u1'], array['basic'], '{"single_choice": 2, "fill_in": 5}', array['J8-u1::fill_in']);
  if jsonb_array_length(r -> 'questions') <> 2 then raise exception 'FAIL: 抽題數 %', r; end if;
  if exists (select 1 from jsonb_array_elements(r -> 'questions') x where x ->> 't' <> 'single_choice') then
    raise exception 'FAIL: 排除題型仍被抽中';
  end if;
  if exists (select 1 from jsonb_array_elements(r -> 'questions') x where x ? 'v') then
    raise exception 'FAIL: 回傳答案來源 v';
  end if;
  if (r ->> 'remaining')::int <> 1998 then raise exception 'FAIL: 用量 %', r ->> 'remaining'; end if;

  r := pageout.bank_browse(array['J8-u1'], null, '50%', 0, 40);
  if (r ->> 'total')::int <> 1 or r -> 'questions' -> 0 ->> 'id' <> 'q-1' then raise exception 'FAIL: 關鍵字跳脫 %', r; end if;
  r := pageout.bank_browse(array['J8-u1'], 'basic', null, 0, 500);
  if (r ->> 'total')::int <> 4 or jsonb_array_length(r -> 'questions') <> 4 then raise exception 'FAIL: 瀏覽 %', r; end if;
  -- 瀏覽過 q-2 → 可讀附圖
  if not exists (select 1 from storage.objects where bucket_id = 'pageout-bank' and name = 'img/k2.webp') then
    raise exception 'FAIL: 取過的題目附圖不可讀';
  end if;
end $$;
commit;

-- 每日上限
begin;
set local role service_role;
update pageout.bank_meta set v = '8' where k = 'daily_limit';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :A, true);
do $$ begin
  perform pageout.bank_browse(array['J8-u1'], null, null, 0, 40);
  raise exception 'FAIL: 超過每日上限仍可取題';
exception when sqlstate '54000' then null; end $$;
commit;
begin;
set local role service_role;
update pageout.bank_meta set v = '2000' where k = 'daily_limit';
do $$ begin
  if (select n from pageout.bank_usage where teacher_id = 't-a') <> 7 then raise exception 'FAIL: 超限的取題未回滾'; end if;
end $$;
commit;

-- 乙老師：讀不到甲取過的附圖
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :B, true);
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'pageout-bank') then
    raise exception 'FAIL: 乙可讀未取過的附圖';
  end if;
end $$;
commit;

-- 未建立老師資料的登入者、未登入者都不能取題
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-0000-4000-8000-000000000003', true);
do $$ begin
  perform pageout.bank_index(8);
  raise exception 'FAIL: 名單外帳號可取題';
exception when sqlstate '42501' then null; end $$;
commit;
-- 名單內但未建立老師資料（未同意條款）
begin;
set local role service_role;
insert into auth.users (id, email) values ('dddddddd-0000-4000-8000-000000000004', 'd@example.com');
insert into pageout.beta_allow (email) values ('d@example.com');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000004', true);
do $$ begin
  if not pageout.beta_status() then raise exception 'FAIL: 名單內帳號 beta_status 為 false'; end if;
  perform pageout.bank_index(8);
  raise exception 'FAIL: 未同意條款可取題';
exception when sqlstate '28000' then null; end $$;
commit;

-- 從白名單移除後立即失去存取
begin;
set local role service_role;
delete from pageout.beta_allow where email = 'b@example.com';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :B, true);
do $$ begin
  if exists (select 1 from pageout.project) then raise exception 'FAIL: 移出名單後仍可讀專案'; end if;
end $$;
commit;
begin;
set local role service_role;
insert into pageout.beta_allow (email) values ('b@example.com');
commit;
begin;
set local role anon;
do $$ begin
  perform pageout.bank_index(8);
  raise exception 'FAIL: anon 可取題';
exception when insufficient_privilege then null; end $$;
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
