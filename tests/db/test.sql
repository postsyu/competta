-- =====================================================================
-- データベースの権限・動作テスト（scripts/test-db.sh から実行）
-- 失敗すると例外で止まる（psql -v ON_ERROR_STOP=1）
-- =====================================================================
\set QUIET on
\o /dev/null
set client_min_messages = warning;

-- ---- テスト用の道具 ------------------------------------------------------
drop schema if exists t cascade;
create schema t;
create table t.vars (k text primary key, v text);
grant usage on schema t to anon, authenticated;
grant all on t.vars to anon, authenticated;

create function t.set(k text, v text) returns void language sql as $$
  insert into t.vars values (k, v) on conflict (k) do update set v = excluded.v $$;
create function t.get(k text) returns text language sql as $$ select v from t.vars where t.vars.k = get.k $$;

-- ログイン中の人を切り替える（null ならログインなし）
create function t.login(p_id uuid, p_email text default null, p_provider text default 'google') returns void
language sql as $$
  select set_config('request.jwt.claims',
    case when p_id is null then '' else
      jsonb_build_object('sub', p_id, 'email', p_email, 'app_metadata', jsonb_build_object('provider', p_provider),
                         'user_metadata', jsonb_build_object('full_name', 'テスト太郎'))::text end, false)
$$;

create function t.today() returns date language sql as $$ select (now() at time zone 'Asia/Tokyo')::date $$;

create function t.assert(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_ok is not true then raise exception 'テスト失敗: %', p_msg; end if;
end $$;

-- SQL を実行して、指定のエラーコード（app.err の文字列）で失敗することを確かめる
create function t.expect_err(p_sql text, p_code text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_code then return; end if;
    raise exception 'テスト失敗: % （期待: %、実際: %）', p_msg, p_code, sqlerrm;
  end;
  raise exception 'テスト失敗: % （エラーにならなかった。期待: %）', p_msg, p_code;
end $$;

-- 権限がないこと（permission denied）を確かめる
create function t.expect_denied(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when insufficient_privilege then return;
            when undefined_table then return;
  end;
  raise exception 'テスト失敗: % （実行できてしまった）', p_msg;
end $$;

grant execute on all functions in schema t to anon, authenticated;

-- ---- テストデータ（Supabase Auth のユーザー） -----------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.com'),   -- 全体管理者
  ('22222222-2222-2222-2222-222222222222', 'b@example.com'),       -- 主催者B
  ('33333333-3333-3333-3333-333333333333', 'c@example.com')        -- 未登録
on conflict do nothing;
update app.settings set admin_emails = array['Owner@Example.com'];

\echo '1. 直接のテーブル読み取りは拒否される'
set role anon;
select t.expect_denied('select * from app.competitions', 'anon が app テーブルを読めない');
select t.expect_denied('select app.cleanup()', 'anon が内部関数を呼べない');
reset role;
set role authenticated;
select t.expect_denied('select * from app.organizers', 'authenticated が app テーブルを読めない');
select t.expect_denied('select app.new_join_password()', 'authenticated が内部関数を呼べない');
reset role;

\echo '2. 主催者の登録'
set role authenticated;
select t.login(null);
select t.expect_err('select public.api_organizer_me()', 'not_authenticated', '未ログインでは me が使えない');
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.assert(public.api_organizer_me()->>'status' = 'unregistered', '未登録の状態が返る');
select t.assert(public.api_organizer_me()->>'suggested_name' = 'テスト太郎', 'Googleの名前が候補になる');
select t.expect_err($$select public.api_register_organizer('B', 'old')$$, 'terms_outdated', '古い規約の版では登録できない');
select t.expect_err($$select public.api_register_organizer('', '2026-12-01')$$, 'invalid_input', '表示名が空では登録できない');
select public.api_register_organizer('主催者B', '2026-12-01');
select t.expect_err($$select public.api_register_organizer('主催者B', '2026-12-01')$$, 'already_registered', '二重登録できない');
select t.assert(public.api_organizer_me()->>'status' = 'active', '登録後は active');
select t.assert((public.api_organizer_me()->>'is_admin')::boolean = false, 'B は管理者ではない');
select t.expect_err('select public.api_admin_overview()', 'forbidden', 'B は管理画面を使えない');

select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select public.api_register_organizer('オーナー', '2026-12-01');
select t.assert((public.api_organizer_me()->>'is_admin')::boolean, 'メールが一致すれば管理者（大文字小文字は区別しない）');
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com', 'email');
select t.assert((public.api_organizer_me()->>'is_admin')::boolean = false, 'Google以外のログインでは管理者にならない');
reset role;

\echo '3. 募集停止と上限'
update app.settings set recruiting = false;
set role authenticated;
select t.login('33333333-3333-3333-3333-333333333333', 'c@example.com');
select t.assert((public.api_public_settings()->>'recruiting_open')::boolean = false, '募集停止中が公開情報に出る');
select t.expect_err($$select public.api_register_organizer('C', '2026-12-01')$$, 'recruiting_closed', '募集停止中は登録できない');
reset role;
update app.settings set recruiting = true, max_organizers = 2;
set role authenticated;
select t.expect_err($$select public.api_register_organizer('C', '2026-12-01')$$, 'recruiting_closed', '上限人数に達したら登録できない');
reset role;
update app.settings set max_organizers = 100;

\echo '4. コンペの作成と所有者の区切り'
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.set('compe', public.api_create_competition('Bのコンペ', (t.today() + 7), '江東GC')::text);
select t.assert(public.api_get_competition_admin(t.get('compe')::uuid)->>'join_password' ~ '^[0-9]{4}$', '共通パスワードは数字4桁');
select t.assert(public.api_get_competition_admin(t.get('compe')::uuid)->>'join_mode' = 'password', '既定はパスワードあり');
select t.assert(jsonb_array_length(public.api_my_competitions()->'competitions') = 1, 'マイページに1件');

select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select t.expect_err(format('select public.api_get_competition_admin(%L)', t.get('compe')), 'forbidden', '他人（管理者でも）のコンペ設定は見られない');
select t.expect_err(format('select public.api_competition_state(%L)', t.get('compe')), 'forbidden', '他人のコンペの入力画面は開けない');
select t.expect_err(format('select public.api_logs(%L)', t.get('compe')), 'forbidden', '他人のコンペのログは見られない');
select t.expect_err(format('select public.api_delete_competition(%L)', t.get('compe')), 'forbidden', '他人のコンペは削除できない');
select t.assert(jsonb_array_length(public.api_my_competitions()->'competitions') = 0, '他人のコンペは一覧に出ない');
reset role;

\echo '5. 設定の保存（参加者・組・上限）'
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select public.api_save_competition(t.get('compe')::uuid, jsonb_build_object(
  'name', 'Bのコンペ', 'event_date', t.today() + 7, 'course', '江東GC', 'status', 'active', 'local_rules', '',
  'groups', '[{"number":1,"start_time":"8:00"},{"number":2}]'::jsonb,
  'members', '[{"name":"山田","group":1},{"name":"佐藤","group":1},{"name":"鈴木","group":1},{"name":"田中","group":2}]'::jsonb,
  'holes', '{"english":[3],"longest":[5],"nearest":[7]}'::jsonb,
  'custom_penalties', '[{"name":"バンカー2回"}]'::jsonb));
select t.assert(jsonb_array_length(public.api_get_competition_admin(t.get('compe')::uuid)->'members') = 4, '参加者4人');
select t.set('yamada', (select x->>'id' from jsonb_array_elements(public.api_get_competition_admin(t.get('compe')::uuid)->'members') x where x->>'name' = '山田'));
select t.set('sato', (select x->>'id' from jsonb_array_elements(public.api_get_competition_admin(t.get('compe')::uuid)->'members') x where x->>'name' = '佐藤'));
select t.set('suzuki', (select x->>'id' from jsonb_array_elements(public.api_get_competition_admin(t.get('compe')::uuid)->'members') x where x->>'name' = '鈴木'));
select t.set('tanaka', (select x->>'id' from jsonb_array_elements(public.api_get_competition_admin(t.get('compe')::uuid)->'members') x where x->>'name' = '田中'));

select t.expect_err(format($$select public.api_save_competition(%L, '{"name":"x","event_date":"2026-12-01","status":"active","members":[{"name":"同じ"},{"name":"同じ"}]}')$$, t.get('compe')),
  'duplicate_member_name', '同じ名前は登録できない');
select t.expect_err(format($$select public.api_save_competition(%L, '{"name":"x","event_date":"2026-12-01","status":"active","members":[{"name":"1234567890123456789012345678901"}]}')$$, t.get('compe')),
  'invalid_member_name', '名前は30文字まで');
select public.api_save_competition(t.get('compe')::uuid, (public.api_get_competition_admin(t.get('compe')::uuid) - 'members' - 'groups')
  || jsonb_build_object('groups', '[{"number":1,"start_time":"8:00"},{"number":2}]'::jsonb,
       'members', (select jsonb_agg(x - 'has_data' order by ord) from jsonb_array_elements(
                     public.api_get_competition_admin(t.get('compe')::uuid)->'members') with ordinality as e(x, ord))
                  || '[{"name":"あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほ"}]'::jsonb));
select t.assert(jsonb_array_length(public.api_get_competition_admin(t.get('compe')::uuid)->'members') = 5, '30文字の名前は登録できる');
select public.api_save_competition(t.get('compe')::uuid, (public.api_get_competition_admin(t.get('compe')::uuid) - 'members' - 'groups')
  || jsonb_build_object('groups', '[{"number":1,"start_time":"8:00"},{"number":2}]'::jsonb,
       'members', (select jsonb_agg(x - 'has_data' order by ord) from jsonb_array_elements(
                     public.api_get_competition_admin(t.get('compe')::uuid)->'members') with ordinality as e(x, ord)
                   where x->>'name' <> 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほ')));
select t.expect_err(format($$select public.api_save_competition(%L, '{"name":"x","event_date":"2026-12-01","status":"active","members":[{"name":"山田","group":9}]}')$$, t.get('compe')),
  'invalid_input', '存在しない組は指定できない');
select t.expect_err(format($$select public.api_save_competition(%L, jsonb_build_object('name','x','event_date','2026-12-01','status','active',
    'members', (select jsonb_agg(jsonb_build_object('name', 'p' || i)) from generate_series(1, 101) i)))$$, t.get('compe')),
  'limit_members', '参加者は100人まで');
select t.expect_err(format($$select public.api_save_competition(%L, jsonb_build_object('name','x','event_date','2026-12-01','status','active',
    'groups', (select jsonb_agg(jsonb_build_object('number', i)) from generate_series(1, 31) i)))$$, t.get('compe')),
  'limit_groups', '組は30まで');
select t.expect_err(format($$select public.api_save_competition(%L, jsonb_build_object('name','x','event_date','2026-12-01','status','active',
    'custom_penalties', (select jsonb_agg(jsonb_build_object('name', 'p' || i)) from generate_series(1, 11) i)))$$, t.get('compe')),
  'limit_custom_penalties', 'オリジナル罰は10まで');
-- 失敗した保存で中身が変わっていないこと
select t.assert(jsonb_array_length(public.api_get_competition_admin(t.get('compe')::uuid)->'members') = 4, '失敗した保存は反映されない');
reset role;

\echo '6. 参加者の参加（招待URL・共通パスワード）'
select t.set('invite', (select invite_token from app.competitions where id = t.get('compe')::uuid));
select t.set('pw', (select join_password from app.competitions where id = t.get('compe')::uuid));
set role anon;
select t.login(null);
select t.expect_err($$select public.api_join_info('nope')$$, 'invite_not_found', '存在しない招待URL');
select t.assert(public.api_join_info(t.get('invite'))->'members' = 'null'::jsonb, 'パスワードありなら名前は先に見せない');
select t.assert(public.api_join_members(t.get('invite'), 'xxxx')->>'error' = 'wrong', 'パスワード違い');
select t.assert(jsonb_array_length(public.api_join_members(t.get('invite'), t.get('pw'))->'members') = 4, '正しいパスワードで名前一覧');
select t.assert(public.api_join(t.get('invite'), t.get('pw'), t.get('tanaka')::uuid)->>'ok' = 'true', '参加できる');
select t.set('tok_tanaka', public.api_join(t.get('invite'), t.get('pw'), t.get('tanaka')::uuid)->>'token');
select t.set('tok_yamada', public.api_join(t.get('invite'), t.get('pw'), t.get('yamada')::uuid)->>'token');
select t.assert(public.api_join(t.get('invite'), t.get('pw'), '00000000-0000-0000-0000-000000000000')->>'error' = 'member_not_found', '他のコンペの参加者は選べない');
select t.assert(public.api_competition_state(t.get('compe')::uuid, t.get('tok_tanaka'))->'me'->>'name' = '田中', '参加トークンで入力画面が開ける');
select t.expect_err(format('select public.api_competition_state(%L)', t.get('compe')), 'not_authenticated', 'トークンなし・未ログインでは開けない');
select t.expect_err(format('select public.api_competition_state(%L, %L)', t.get('compe'), 'bad'), 'not_authenticated', '偽のトークンでは開けない');
select t.expect_err(format('select public.api_logs(%L)', t.get('compe')), 'not_authenticated', '参加者は入力ログを見られない');
select t.expect_err(format('select public.api_get_competition_admin(%L)', t.get('compe')), 'not_authenticated', '参加者は設定を見られない');
reset role;

\echo '7. 入力（参加者と主催者）'
select t.set('ob', id::text) from app.penalty_types where code = 'ob';
select t.set('pond', id::text) from app.penalty_types where code = 'pond';
select t.set('english', id::text) from app.penalty_types where code = 'english';
set role anon;
select t.assert((public.api_add_penalty(t.get('compe')::uuid, t.get('yamada')::uuid, 1,
  t.get('ob')::uuid, 1, t.get('tok_tanaka'))->>'count')::int = 1, '参加者がOBを記録');
select t.expect_err(format($$select public.api_add_penalty(%L, %L, 1, t.get('english')::uuid, 1, %L)$$,
  t.get('compe'), t.get('yamada'), t.get('tok_tanaka')), 'not_english_hole', '英語禁止ホール以外では英語の罰は付けられない');
select public.api_set_leader(t.get('compe')::uuid, 5, 'longest', t.get('sato')::uuid, t.get('tok_yamada'));
select t.expect_err(format($$select public.api_set_leader(%L, 6, 'longest', %L, %L)$$, t.get('compe'), t.get('sato'), t.get('tok_yamada')),
  'invalid_input', 'ドラコン対象外のホール');
reset role;
-- 内部の関数は anon からは呼べないので、確認は管理者権限で
select t.assert((select count(*) from app.audit_logs where compe_id = t.get('compe')::uuid and actor_name = '田中') = 1, 'ログに入力者（参加者名）が残る');

set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.assert(public.api_competition_state(t.get('compe')::uuid)->'compe'->>'is_owner' = 'true', '主催者はトークンなしで入力画面を開ける');
select public.api_add_penalty(t.get('compe')::uuid, t.get('sato')::uuid, 2, t.get('pond')::uuid, 1);
select t.assert(public.api_logs(t.get('compe')::uuid)->0->>'actor' = '主催者（主催者B）', 'ログに主催者と記録される');
select t.assert(jsonb_array_length(public.api_logs(t.get('compe')::uuid)) = 3, 'ログは3件');
reset role;

\echo '8. オリンピック'
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select public.api_save_competition(t.get('compe')::uuid, (public.api_get_competition_admin(t.get('compe')::uuid) - 'members' - 'groups')
  || jsonb_build_object('event_date', t.today() + 7, 'olympic', '{"enabled":true}'::jsonb,
       'groups', '[{"number":1,"start_time":"8:00"},{"number":2}]'::jsonb,
       'members', (select jsonb_agg(x - 'has_data' order by ord) from jsonb_array_elements(
                     public.api_get_competition_admin(t.get('compe')::uuid)->'members') with ordinality as e(x, ord)),
       'custom_penalties', public.api_get_competition_admin(t.get('compe')::uuid)->'custom_penalties'));
reset role;
select t.set('g1', (select id::text from app.groups where compe_id = t.get('compe')::uuid and number = 1));
select t.set('g2', (select id::text from app.groups where compe_id = t.get('compe')::uuid and number = 2));
set role authenticated;
select public.api_save_olympic(t.get('compe')::uuid, 1, t.get('g1')::uuid, jsonb_build_array(
  jsonb_build_object('member_id', t.get('yamada'), 'state', 'ranked', 'rank', 1, 'made', true),
  jsonb_build_object('member_id', t.get('sato'), 'state', 'ranked', 'rank', 2),
  jsonb_build_object('member_id', t.get('suzuki'), 'state', 'giveup')));
select t.assert(jsonb_array_length(public.api_competition_state(t.get('compe')::uuid)->'olympic_results') = 3, 'オリンピックの結果3件');
select t.expect_err(format($$select public.api_save_olympic(%L, 1, %L, '[]')$$, t.get('compe'), t.get('g2')), 'olympic_group_size', '1人の組ではオリンピック不可');
select t.expect_err(format($$select public.api_save_olympic(%L, 1, %L, jsonb_build_array(jsonb_build_object('member_id', %L, 'state', 'ranked', 'rank', 2)))$$,
  t.get('compe'), t.get('g1'), t.get('yamada')), 'invalid_input', '順位は1から');
reset role;
-- 設定の保存で参加者が残っていれば記録も残る
select t.assert((select count(*) from app.penalty_counts where compe_id = t.get('compe')::uuid) = 2, '保存しても既存の記録は残る');

\echo '9. パスワードの総当たり対策'
set role anon;
select t.login(null);
select public.api_join_members(t.get('invite'), 'bad') from generate_series(1, 9);
select t.assert(public.api_join_members(t.get('invite'), 'bad')->>'error' = 'locked', '10回連続で間違えるとロック');
select t.assert(public.api_join_members(t.get('invite'), t.get('pw'))->>'error' = 'locked', 'ロック中は正しいパスワードでも入れない');
reset role;
update app.join_attempts set locked_until = now() - interval '1 second' where compe_id = t.get('compe')::uuid;
set role anon;
select t.assert(public.api_join_members(t.get('invite'), t.get('pw'))->>'ok' = 'true', 'ロックが解けたら入れる');
reset role;
-- 累計50回：40回分を進めて、あと10回で停止させる
update app.join_attempts set total = 40, consecutive = 0 where compe_id = t.get('compe')::uuid;
set role anon;
select public.api_join_members(t.get('invite'), 'bad') from generate_series(1, 9);
select t.assert(public.api_join_members(t.get('invite'), 'bad')->>'error' = 'blocked', '累計50回で停止');
reset role;
update app.join_attempts set locked_until = null where compe_id = t.get('compe')::uuid;
set role anon;
select t.assert(public.api_join_members(t.get('invite'), t.get('pw'))->>'error' = 'blocked', '停止中は正しいパスワードでも入れない');
reset role;
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.assert(public.api_get_competition_admin(t.get('compe')::uuid)->>'join_blocked' = 'true', '主催者の設定画面に停止中が出る');
select t.expect_err(format($$select public.api_set_join(%L, 'password', '12')$$, t.get('compe')), 'invalid_join_password', 'パスワードは4文字以上');
select public.api_set_join(t.get('compe')::uuid, 'password', '5678');
select t.assert(public.api_get_competition_admin(t.get('compe')::uuid)->>'join_blocked' = 'false', 'パスワードを変えると停止が解ける');
reset role;
set role anon;
select t.assert(public.api_join_members(t.get('invite'), '5678')->>'ok' = 'true', '新しいパスワードで入れる');
reset role;

\echo '10. パスワードなし・招待URLの再発行'
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select public.api_set_join(t.get('compe')::uuid, 'none', null);
reset role;
set role anon;
select t.assert(jsonb_array_length(public.api_join_info(t.get('invite'))->'members') = 4, 'パスワードなしなら最初から名前一覧');
select t.assert(public.api_join(t.get('invite'), null, t.get('suzuki')::uuid)->>'ok' = 'true', 'パスワードなしで参加できる');
reset role;
set role authenticated;
select t.set('invite2', public.api_regenerate_invite(t.get('compe')::uuid));
reset role;
set role anon;
select t.expect_err(format('select public.api_join_info(%L)', t.get('invite')), 'invite_not_found', '古い招待URLは使えない');
select t.expect_err(format('select public.api_competition_state(%L, %L)', t.get('compe'), t.get('tok_tanaka')), 'not_authenticated', '再発行前の参加トークンは使えない');
select t.assert(public.api_join_info(t.get('invite2'))->'compe'->>'name' = 'Bのコンペ', '新しい招待URLは使える');
reset role;

\echo '11. ダッシュボード'
select t.set('public', (select public_token from app.competitions where id = t.get('compe')::uuid));
set role anon;
select t.assert(public.api_dashboard(t.get('public'))->'compe'->>'id' = t.get('compe'), 'ダッシュボードはコンペIDを返す（F-28a）');
select t.assert(not (public.api_dashboard(t.get('public'))->'compe' ? 'invite_token'), 'ダッシュボードに招待トークンは出ない');
select t.assert(not (public.api_dashboard(t.get('public'))::text like '%' || t.get('invite2') || '%'), 'ダッシュボードのどこにも招待トークンはない');
select t.assert(public.api_dashboard('nope')->>'error' = 'not_found', '存在しないダッシュボード');
reset role;

\echo '12. 参加者ログインの期限（開催日の3日後まで）'
update app.competitions set event_date = t.today() - 3 where id = t.get('compe')::uuid;
set role anon;
select t.set('tok_suzuki', public.api_join(t.get('invite2'), null, t.get('suzuki')::uuid)->>'token');
select t.assert(public.api_competition_state(t.get('compe')::uuid, t.get('tok_suzuki'))->'me'->>'name' = '鈴木', '開催日の3日後はまだ使える');
reset role;
update app.competitions set event_date = t.today() - 4 where id = t.get('compe')::uuid;
set role anon;
select t.expect_err(format('select public.api_competition_state(%L, %L)', t.get('compe'), t.get('tok_suzuki')), 'not_authenticated', '4日後は使えない');
select t.expect_err(format('select public.api_join_info(%L)', t.get('invite2')), 'invite_expired', '4日後は招待URLも使えない');
reset role;
update app.competitions set event_date = t.today() + 7 where id = t.get('compe')::uuid;

\echo '13. コンペ数の上限'
update app.settings set max_open_compes = 2, max_compes_per_day = 3;
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select public.api_create_competition('2件目', t.today(), '');
select t.expect_err($$select public.api_create_competition('3件目', t.today(), '')$$, 'limit_open_compes', '準備中・開催中は上限まで');
reset role;
update app.competitions set status = 'finished' where name = '2件目';
set role authenticated;
select public.api_create_competition('3件目', t.today(), '');
reset role;
update app.competitions set status = 'finished' where name = '3件目';
select t.set('c2', id::text) from app.competitions where name = '2件目';
set role authenticated;
select t.expect_err($$select public.api_create_competition('4件目', t.today(), '')$$, 'limit_daily_compes', '1日の作成数の上限');
reset role;
update app.settings set max_open_compes = 1;  -- 開催中の「Bのコンペ」で上限に達している状態
set role authenticated;
select t.expect_err(format($$select public.api_save_competition(%L, '{"name":"2件目","event_date":"2026-12-01","status":"active"}')$$,
  t.get('c2')), 'limit_open_compes', '終了から戻すときも上限を守る');
reset role;
update app.settings set max_open_compes = 10, max_compes_per_day = 20;

\echo '14. 停止された主催者'
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select t.expect_err($$select public.api_admin_set_organizer_status('11111111-1111-1111-1111-111111111111', 'suspended')$$, 'forbidden', '管理者は自分を停止できない');
select public.api_admin_set_organizer_status('22222222-2222-2222-2222-222222222222', 'suspended');
select t.assert((public.api_admin_overview()->>'organizers')::int = 2, '利用状況に主催者数');
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.assert(public.api_organizer_me()->>'status' = 'suspended', '停止中と分かる');
select t.expect_err('select public.api_my_competitions()', 'suspended', '停止中はマイページを使えない');
select t.expect_err(format('select public.api_competition_state(%L)', t.get('compe')), 'suspended', '停止中は入力画面を開けない');
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select public.api_admin_set_organizer_status('22222222-2222-2222-2222-222222222222', 'active');
reset role;

\echo '15. お問い合わせのオン・オフ'
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select t.expect_err($$select public.api_admin_update_settings(true, true, 'https://evil.example.com/')$$, 'invalid_contact_url', 'Googleフォーム以外のURLは不可');
select t.expect_err($$select public.api_admin_update_settings(true, true, '')$$, 'invalid_contact_url', '受付オンならURLが必要');
select public.api_admin_update_settings(true, true, 'https://forms.gle/abc');
reset role;
set role anon;
select t.assert(public.api_public_settings()->>'contact_url' = 'https://forms.gle/abc', '受付中はURLが公開される');
reset role;
set role authenticated;
select public.api_admin_update_settings(true, false, 'https://forms.gle/abc');
reset role;
set role anon;
select t.assert(public.api_public_settings()->>'contact_url' = '', '受付オフならURLは出ない');
reset role;

\echo '16. 参加者の削除と記録'
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.assert((select (x->>'has_data')::boolean from jsonb_array_elements(public.api_get_competition_admin(t.get('compe')::uuid)->'members') x
                  where x->>'name' = '山田'), '記録のある参加者が分かる');
select public.api_save_competition(t.get('compe')::uuid, jsonb_build_object(
  'name', 'Bのコンペ', 'event_date', t.today() + 7, 'status', 'active',
  'groups', '[{"number":1}]'::jsonb,
  'members', jsonb_build_array(jsonb_build_object('id', t.get('sato'), 'name', '佐藤さん', 'group', 1),
                               jsonb_build_object('id', t.get('suzuki'), 'name', '鈴木', 'group', 1)),
  'holes', '{"longest":[5]}'::jsonb));
reset role;
select t.assert((select count(*) from app.penalty_counts where member_id = t.get('yamada')::uuid) = 0, '削除した参加者の記録は消える');
select t.assert((select count(*) from app.audit_logs where target_name = '山田') >= 1, 'ログには名前が残る');
select t.assert((select member_id from app.contest_leaders where compe_id = t.get('compe')::uuid and hole = 5)::text = t.get('sato'), '改名してもドラコンは残る');
select t.assert((select name from app.members where id = t.get('sato')::uuid) = '佐藤さん', '改名できる');

\echo '16b. 準備チェックリスト'
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
-- 基本設定：保存前は既定の9項目
select t.assert(jsonb_array_length(public.api_checklist_template()->'items') = 9, '基本設定の既定は9項目');
select t.assert((public.api_checklist_template()->>'saved')::boolean = false, '保存前は saved=false');
-- 既定で作ったコンペはチェックリストを使わない
select t.set('cl0', public.api_create_competition('CLなし', t.today() + 20, '')::text);
select t.assert((public.api_checklist(t.get('cl0')::uuid)->>'enabled')::boolean = false, '既定は使わない');
select t.assert(jsonb_array_length(public.api_checklist(t.get('cl0')::uuid)->'items') = 0, '使わないときは項目も作らない');
select t.assert((select x->'checklist' from jsonb_array_elements(public.api_my_competitions()->'competitions') x
                  where x->>'id' = t.get('cl0')) = 'null'::jsonb, '使わないコンペはマイページに進み具合を出さない');
-- 基本設定を保存（既定を外して2件に）
select public.api_save_checklist_template('[{"name":"コース予約","memo":"","offset_days":-30},{"name":"お礼","memo":"","offset_days":null}]'::jsonb);
select t.assert(jsonb_array_length(public.api_checklist_template()->'items') = 2, '保存した基本設定が返る');
select t.expect_err($$select public.api_save_checklist_template('[{"name":"","memo":""}]'::jsonb)$$, 'invalid_input', '空の項目名は保存できない');
select t.expect_err($$select public.api_save_checklist_template(jsonb_build_array(jsonb_build_object('name', repeat('あ', 41))))$$, 'invalid_input', '項目名41文字は保存できない');
select t.expect_err($$select public.api_save_checklist_template(jsonb_build_array(jsonb_build_object('name', 'x', 'memo', repeat('あ', 201))))$$, 'invalid_input', 'メモ201文字は保存できない');
select t.expect_err($$select public.api_save_checklist_template('[{"name":"x","offset_days":400}]'::jsonb)$$, 'invalid_input', '期限の日数は±365まで');
select t.expect_err($$select public.api_save_checklist_template((select jsonb_agg(jsonb_build_object('name', 'x' || g)) from generate_series(1, 31) g))$$, 'limit_checklist', '31件は保存できない');
select t.assert(jsonb_array_length(public.api_checklist_template()->'items') = 2, '失敗した保存で基本設定は変わらない');
-- 作成時に使う：基本設定がコピーされる
select t.set('cl1', public.api_create_competition('CLあり', t.today() + 10, '', true)::text);
select t.assert(jsonb_array_length(public.api_checklist(t.get('cl1')::uuid)->'items') = 2, '基本設定からコピーされる');
select t.assert((public.api_checklist(t.get('cl1')::uuid)->'items'->0->>'due')::date = t.today() - 20, '期限は開催日から計算（期限切れ）');
select t.assert((select x->'checklist'->>'overdue' from jsonb_array_elements(public.api_my_competitions()->'competitions') x
                  where x->>'id' = t.get('cl1'))::int = 1, 'マイページに期限切れ1件');
-- あとから使う：その時点の基本設定からコピー
select public.api_set_checklist_enabled(t.get('cl0')::uuid, true);
select t.assert(jsonb_array_length(public.api_checklist(t.get('cl0')::uuid)->'items') = 2, 'あとから使うと基本設定からコピー');
-- 基本設定を変えても作成済みのコンペは変わらない
select public.api_reset_checklist_template();
select t.assert(jsonb_array_length(public.api_checklist_template()->'items') = 9, '既定に戻せる');
select t.assert(jsonb_array_length(public.api_checklist(t.get('cl1')::uuid)->'items') = 2, '基本設定の変更は作成済みのコンペに反映しない');
-- チェックと編集
select t.set('item1', public.api_checklist(t.get('cl1')::uuid)->'items'->0->>'id');
select t.set('item2', public.api_checklist(t.get('cl1')::uuid)->'items'->1->>'id');
select public.api_check_checklist_item(t.get('cl1')::uuid, t.get('item1')::uuid, true);
select t.assert(public.api_checklist(t.get('cl1')::uuid)->'items'->0->>'checked_at' is not null, 'チェックした日時が残る');
select t.assert((select x->'checklist'->>'remaining' from jsonb_array_elements(public.api_my_competitions()->'competitions') x
                  where x->>'id' = t.get('cl1'))::int = 1, '残り1件');
select public.api_save_checklist(t.get('cl1')::uuid, jsonb_build_array(
  jsonb_build_object('id', t.get('item2'), 'name', 'お礼を送る', 'memo', 'LINEで', 'due_mode', 'date', 'due_date', t.today() + 30, 'checked', false),
  jsonb_build_object('id', t.get('item1'), 'name', 'コース予約', 'memo', '', 'due_mode', 'offset', 'offset_days', -30, 'checked', true),
  jsonb_build_object('name', '賞品', 'memo', '', 'due_mode', 'none', 'checked', false)));
select t.assert(public.api_checklist(t.get('cl1')::uuid)->'items'->0->>'name' = 'お礼を送る', '並べ替え・名前の変更');
select t.assert(public.api_checklist(t.get('cl1')::uuid)->'items'->1->>'checked_at' is not null, '保存してもチェックは残る');
select t.assert(jsonb_array_length(public.api_checklist(t.get('cl1')::uuid)->'items') = 3, '項目の追加');
select t.expect_err(format($$select public.api_save_checklist(%L, '[{"name":"x","due_mode":"offset"}]'::jsonb)$$, t.get('cl1')), 'invalid_input', '日数のない offset は保存できない');
select t.expect_err(format($$select public.api_save_checklist(%L, '[{"name":"x","due_mode":"later"}]'::jsonb)$$, t.get('cl1')), 'invalid_input', '不明な期限の種類は保存できない');
-- 開催日を変えると offset の期限だけ動く
select public.api_save_competition(t.get('cl1')::uuid, jsonb_build_object('name', 'CLあり', 'event_date', t.today() + 40, 'course', '', 'status', 'preparing', 'local_rules', ''));
select t.assert((public.api_checklist(t.get('cl1')::uuid)->'items'->1->>'due')::date = t.today() + 10, '開催日を変えると「○日前」の期限が動く');
select t.assert((public.api_checklist(t.get('cl1')::uuid)->'items'->0->>'due')::date = t.today() + 30, '日付で指定した期限は動かない');
-- 使わないにしても消えない
select public.api_set_checklist_enabled(t.get('cl1')::uuid, false);
select t.assert((public.api_checklist(t.get('cl1')::uuid)->>'enabled')::boolean = false, '使わないにできる');
select public.api_set_checklist_enabled(t.get('cl1')::uuid, true);
select t.assert(jsonb_array_length(public.api_checklist(t.get('cl1')::uuid)->'items') = 3, '戻すと元の項目のまま');
select t.assert(public.api_checklist(t.get('cl1')::uuid)->'items'->1->>'checked_at' is not null, '戻すとチェックもそのまま');
-- 他人・参加者・未ログインは触れない
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.expect_err(format('select public.api_checklist(%L)', t.get('cl1')), 'forbidden', '他人のチェックリストは見られない');
select t.expect_err(format('select public.api_check_checklist_item(%L, %L, false)', t.get('cl1'), t.get('item1')), 'forbidden', '他人のチェックリストはチェックできない');
select t.expect_err(format($$select public.api_save_checklist(%L, '[]'::jsonb)$$, t.get('cl1')), 'forbidden', '他人のチェックリストは保存できない');
select t.expect_err(format('select public.api_set_checklist_enabled(%L, false)', t.get('cl1')), 'forbidden', '他人のコンペの切り替えはできない');
select t.expect_err(format('select public.api_check_checklist_item(%L, %L, false)', t.get('compe'), t.get('item1')), 'not_found', '別のコンペの項目はチェックできない');
select t.assert(jsonb_array_length(public.api_checklist_template()->'items') = 9, '基本設定は主催者ごと');
select t.login(null);
select t.expect_err(format('select public.api_checklist(%L)', t.get('cl1')), 'not_authenticated', '参加者・未ログインでは見られない');
reset role;
set role anon;
select t.expect_err(format('select public.api_checklist(%L)', t.get('cl1')), 'not_authenticated', 'anon では見られない');
reset role;
select t.assert((select version from app.competitions where id = t.get('cl1')::uuid) >= 1, 'version は残る');
-- コンペを削除するとチェックリストも消える
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select public.api_delete_competition(t.get('cl0')::uuid);
select public.api_delete_competition(t.get('cl1')::uuid);
reset role;
select t.assert(not exists (select 1 from app.checklist_items where compe_id in (t.get('cl0')::uuid, t.get('cl1')::uuid)), 'コンペの削除でチェックリストも消える');
select t.assert(exists (select 1 from app.organizers where id = '11111111-1111-1111-1111-111111111111' and not checklist_saved), '既定に戻したので saved=false');

\echo '16c. スコアと表彰式・固定ハンデ'
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
-- 名簿
select public.api_save_roster('[{"name":"山田","handicap":12.4},{"name":"佐藤","handicap":-2.0},{"name":"鈴木","handicap":null}]'::jsonb);
select t.assert(jsonb_array_length(public.api_roster()->'items') = 3, '名簿を保存できる');
select t.assert((public.api_roster()->'items'->1->>'handicap')::numeric = -2.0, 'プラスハンデ（マイナスの値）');
select t.expect_err($$select public.api_save_roster('[{"name":"x","handicap":12.45}]'::jsonb)$$, 'invalid_handicap', 'ハンデは小数1桁まで');
select t.expect_err($$select public.api_save_roster('[{"name":"x","handicap":55}]'::jsonb)$$, 'invalid_handicap', 'ハンデは54まで');
select t.expect_err($$select public.api_save_roster('[{"name":"x","handicap":-10.1}]'::jsonb)$$, 'invalid_handicap', 'プラスハンデは10まで');
select t.expect_err($$select public.api_save_roster('[{"name":"x","handicap":"12"}]'::jsonb)$$, 'invalid_handicap', 'ハンデは数値');
select t.expect_err($$select public.api_save_roster('[{"name":"x"},{"name":"x"}]'::jsonb)$$, 'duplicate_member_name', '名簿の名前の重複は不可');
select t.expect_err($$select public.api_save_roster((select jsonb_agg(jsonb_build_object('name', 'p' || g)) from generate_series(1, 201) g))$$, 'limit_roster', '名簿は200人まで');
select t.assert(jsonb_array_length(public.api_roster()->'items') = 3, '失敗した保存で名簿は変わらない');
-- コンペ：既定は使わない。使うとハンデが見える
select t.set('sc1', public.api_create_competition('表彰式テスト', t.today() + 5, '')::text);
select t.assert((public.api_get_competition_admin(t.get('sc1')::uuid)->>'scoring_enabled')::boolean = false, '既定は使わない');
select public.api_set_scoring(t.get('sc1')::uuid, true);
select public.api_save_competition(t.get('sc1')::uuid, '{"name":"表彰式テスト","event_date":"2026-12-20","status":"active","members":[{"name":"山田"},{"name":"高橋"}]}'::jsonb);
select t.assert((public.api_copy_handicaps(t.get('sc1')::uuid, 'roster')->>'added')::int = 2, '名簿からコピー：いない人は追加');
select t.assert((select (x->>'handicap')::numeric from jsonb_array_elements(public.api_scores(t.get('sc1')::uuid)->'members') x where x->>'name' = '山田') = 12.4, '同じ名前の人はハンデを上書き');
select t.assert(jsonb_array_length(public.api_scores(t.get('sc1')::uuid)->'members') = 4, '参加者は4人');
-- 過去のコンペからコピー
select t.set('sc2', public.api_create_competition('次のコンペ', t.today() + 30, '')::text);
select public.api_set_scoring(t.get('sc2')::uuid, true);
select t.assert((public.api_copy_handicaps(t.get('sc2')::uuid, t.get('sc1'))->>'added')::int = 4, '過去のコンペから名前とハンデをコピー');
select t.expect_err(format('select public.api_copy_handicaps(%L, %L)', t.get('sc2'), t.get('sc2')), 'invalid_input', '自分自身からはコピーできない');
select t.expect_err(format('select public.api_copy_handicaps(%L, %L)', t.get('sc2'), 'abc'), 'invalid_input', '不正なコピー元');
-- 結果の入力
select t.set('m_yamada', (select x->>'member_id' from jsonb_array_elements(public.api_scores(t.get('sc1')::uuid)->'members') x where x->>'name' = '山田'));
select t.set('m_sato', (select x->>'member_id' from jsonb_array_elements(public.api_scores(t.get('sc1')::uuid)->'members') x where x->>'name' = '佐藤'));
select public.api_save_scores(t.get('sc1')::uuid, jsonb_build_array(
  jsonb_build_object('member_id', t.get('m_yamada'), 'handicap', 12.4, 'front', 48, 'back', 45, 'withdrawn', false),
  jsonb_build_object('member_id', t.get('m_sato'), 'handicap', -2.0, 'front', 36, 'back', null, 'withdrawn', true)), '[5,10]');
select t.assert((public.api_scores(t.get('sc1')::uuid)->'tobi') = '[5, 10]'::jsonb, '飛び賞の順位を保存');
select t.expect_err(format($$select public.api_save_scores(%L, jsonb_build_array(jsonb_build_object('member_id', %L, 'front', 100)))$$, t.get('sc1'), t.get('m_yamada')), 'invalid_score', '打数は99まで');
select t.expect_err(format($$select public.api_save_scores(%L, '[]', '[1]')$$, t.get('sc1')), 'invalid_input', '飛び賞は2位以上');
select t.expect_err(format($$select public.api_save_scores(%L, jsonb_build_array(jsonb_build_object('member_id', %L, 'front', 40)))$$, t.get('sc2'), t.get('m_yamada')), 'invalid_input', '別のコンペの参加者には保存できない');
-- 結果の画面から参加者を削除
select t.set('m2_del', (select x->>'member_id' from jsonb_array_elements(public.api_scores(t.get('sc2')::uuid)->'members') x where x->>'name' = '鈴木'));
select t.expect_err(format($$select public.api_save_scores(%L, '[]', null, jsonb_build_array(%L))$$, t.get('sc2'), t.get('m_yamada')), 'invalid_input', '別のコンペの参加者は削除できない');
select t.expect_err(format($$select public.api_save_scores(%L, '[]', null, '["abc"]')$$, t.get('sc2')), 'invalid_input', '不正な id は削除できない');
select public.api_save_scores(t.get('sc2')::uuid, '[]', null, jsonb_build_array(t.get('m2_del')));
select t.assert(jsonb_array_length(public.api_scores(t.get('sc2')::uuid)->'members') = 3, '結果の画面から参加者を削除');
-- 公開前：ダッシュボードにハンデは出るが結果は出ない
select t.set('sc1_pub', public.api_get_competition_admin(t.get('sc1')::uuid)->>'public_token');
select t.login(null);
reset role;
set role anon;
select t.assert((select (x->>'handicap')::numeric from jsonb_array_elements(public.api_dashboard(t.get('sc1_pub'))->'players') x where x->>'name' = '山田') = 12.4, 'ダッシュボードにハンデが出る');
select t.assert(public.api_dashboard(t.get('sc1_pub'))->'scoring'->'scores' = 'null'::jsonb, '公開前は結果を出さない');
select t.expect_err(format('select public.api_scores(%L)', t.get('sc1')), 'not_authenticated', 'anon は結果の入力画面を読めない');
reset role;
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select public.api_publish_results(t.get('sc1')::uuid, true);
select t.login(null);
reset role;
set role anon;
select t.assert(jsonb_array_length(public.api_dashboard(t.get('sc1_pub'))->'scoring'->'scores') = 4, '公開後は結果を出す');
reset role;
-- 使わないにするとハンデも結果も出さない
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select public.api_set_scoring(t.get('sc1')::uuid, false);
select t.assert((select x->'handicap' from jsonb_array_elements(public.api_competition_state(t.get('sc1')::uuid)->'players') x where x->>'name' = '山田') = 'null'::jsonb, '使わないときはハンデを出さない');
select t.assert(public.api_competition_state(t.get('sc1')::uuid)->'scoring'->'scores' = 'null'::jsonb, '使わないときは結果を出さない');
select t.assert((select (x->>'handicap')::numeric from jsonb_array_elements(public.api_scores(t.get('sc1')::uuid)->'members') x where x->>'name' = '山田') = 12.4, '使わないにしても値は消えない');
-- 名簿に反映
select public.api_save_scores(t.get('sc1')::uuid, jsonb_build_array(jsonb_build_object('member_id', t.get('m_yamada'), 'handicap', 10.0, 'front', 48, 'back', 45)));
select t.assert((public.api_roster_from_compe(t.get('sc1')::uuid)->>'updated')::int >= 2, '名簿に反映（上書き）');
select t.assert((select (x->>'handicap')::numeric from jsonb_array_elements(public.api_roster()->'items') x where x->>'name' = '山田') = 10.0, '名簿のハンデが変わる');
-- 他人は触れない
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.expect_err(format('select public.api_scores(%L)', t.get('sc1')), 'forbidden', '他人の結果は見られない');
select t.expect_err(format($$select public.api_save_scores(%L, '[]')$$, t.get('sc1')), 'forbidden', '他人の結果は保存できない');
select t.expect_err(format('select public.api_publish_results(%L, true)', t.get('sc1')), 'forbidden', '他人は公開できない');
select t.expect_err(format('select public.api_roster_from_compe(%L)', t.get('sc1')), 'forbidden', '他人のコンペから名簿に反映できない');
select t.expect_err(format('select public.api_copy_handicaps(%L, %L)', t.get('compe'), t.get('sc1')), 'forbidden', '他人のコンペからはコピーできない');
select t.assert(jsonb_array_length(public.api_roster()->'items') = 0, '名簿は主催者ごと');
-- 後片付け
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select public.api_delete_competition(t.get('sc1')::uuid);
select public.api_delete_competition(t.get('sc2')::uuid);
reset role;

\echo '16d. コンペのホーム'
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select t.set('h1', public.api_create_competition('ホームのテスト', t.today() + 3, '')::text);
select t.assert((public.api_compe_home(t.get('h1')::uuid)->>'invite_shared')::boolean = false, '最初は招待未共有');
select t.assert(public.api_compe_home(t.get('h1')::uuid)->>'invite_token' is not null, 'ホームに招待トークン');
select public.api_mark_invite_shared(t.get('h1')::uuid);
select t.assert((public.api_compe_home(t.get('h1')::uuid)->>'invite_shared')::boolean, '招待の共有を記録');
-- 設定の保存で機能をオン・オフ
select public.api_save_competition(t.get('h1')::uuid, jsonb_build_object('name', 'ホームのテスト', 'event_date', t.today() + 3, 'status', 'preparing', 'checklist_enabled', true, 'scoring_enabled', true, 'members', '[{"name":"山田"}]'::jsonb));
select t.assert((public.api_compe_home(t.get('h1')::uuid)->'checklist'->>'total')::int = 9, '保存でチェックリストを使う（基本設定からコピー）');
select t.assert(public.api_compe_home(t.get('h1')::uuid)->'scoring' is not null and (public.api_compe_home(t.get('h1')::uuid)->'scoring'->>'entered')::int = 0, '保存でスコアと表彰式を使う');
select public.api_save_competition(t.get('h1')::uuid, jsonb_build_object('name', 'ホームのテスト', 'event_date', t.today() + 3, 'status', 'preparing', 'members', '[{"name":"山田"}]'::jsonb));
select t.assert((public.api_compe_home(t.get('h1')::uuid)->'checklist'->>'total')::int = 9, 'キーがなければ機能は変えない');
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.expect_err(format('select public.api_compe_home(%L)', t.get('h1')), 'forbidden', '他人のホームは見られない');
select t.expect_err(format('select public.api_mark_invite_shared(%L)', t.get('h1')), 'forbidden', '他人のコンペに記録できない');
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select public.api_delete_competition(t.get('h1')::uuid);
reset role;

\echo '16e. コンペ概要・コースのURL・開催の自動切り替え・後半ホールの表示'
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
-- 前回のコンペ（結果を公開）
select t.set('p1', public.api_create_competition('前回のコンペ', t.today() - 30, '')::text);
select public.api_save_competition(t.get('p1')::uuid, jsonb_build_object('name', '前回のコンペ', 'event_date', t.today() - 30, 'status', 'finished', 'scoring_enabled', true, 'members', '[{"name":"山田"}]'::jsonb));
select t.set('p2', public.api_create_competition('今回のコンペ', t.today() + 10, '')::text);
select t.assert((public.api_get_competition_admin(t.get('p2')::uuid)->>'auto_status')::boolean, '開催の自動切り替えは既定でオン');
select t.assert(jsonb_array_length(public.api_get_competition_admin(t.get('p2')::uuid)->'previous_candidates') = 0, '結果が未公開なら前回の候補にならない');
select public.api_publish_results(t.get('p1')::uuid, true);
select t.assert(public.api_get_competition_admin(t.get('p2')::uuid)->'previous_candidates'->0->>'id' = t.get('p1'), '公開済みのコンペが前回の候補になる');
select t.assert(jsonb_array_length(public.api_get_competition_admin(t.get('p1')::uuid)->'previous_candidates') = 0, '自分自身は候補にならない');
select t.set('base', jsonb_build_object('name', '今回のコンペ', 'event_date', t.today() + 10, 'status', 'preparing', 'members', '[{"name":"佐藤"}]'::jsonb)::text);
select t.expect_err(format('select public.api_save_competition(%L, %L::jsonb || %L::jsonb)', t.get('p2'), t.get('base'), '{"course_url":"http://example.com"}'), 'invalid_url', 'https 以外のURLは保存できない');
select t.expect_err(format('select public.api_save_competition(%L, %L::jsonb || %L::jsonb)', t.get('p2'), t.get('base'), '{"access_url":"https://example.com/a b"}'), 'invalid_url', '空白を含むURLは保存できない');
select t.expect_err(format('select public.api_save_competition(%L, %L::jsonb || jsonb_build_object(''notice'', repeat(''あ'', 501)))', t.get('p2'), t.get('base')), 'invalid_input', 'お知らせは500文字まで');
select public.api_save_competition(t.get('p2')::uuid, t.get('base')::jsonb || jsonb_build_object(
  'notice', '7:30 集合', 'course_url', 'https://example.com/course', 'access_url', 'https://example.com/access',
  'previous_compe_id', t.get('p1'), 'auto_status', false, 'holes', '{"longest":[12],"back_restart":true}'::jsonb));
select t.set('p2tok', public.api_get_competition_admin(t.get('p2')::uuid)->>'public_token');
reset role;
set role anon;
select t.login(null);
select t.assert(public.api_dashboard(t.get('p2tok'))->'overview'->>'notice' = '7:30 集合', 'ダッシュボードにお知らせ');
select t.assert(public.api_dashboard(t.get('p2tok'))->'overview'->>'course_url' = 'https://example.com/course', 'ダッシュボードにコースのURL');
select t.assert(public.api_dashboard(t.get('p2tok'))->'overview'->'previous'->>'name' = '前回のコンペ', '準備中は前回の記録を出す');
select t.assert(jsonb_array_length(public.api_dashboard(t.get('p2tok'))->'overview'->'previous'->'body'->'scoring'->'scores') = 1, '前回の記録に公開済みの結果');
select t.assert((public.api_dashboard(t.get('p2tok'))->'holes'->>'back_restart')::boolean, '後半ホールの表示を返す');
reset role;
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
select t.assert(public.api_competition_state(t.get('p2')::uuid)->'overview'->'previous' is not null, '入力画面にも前回の記録');
-- 前回のコンペの結果を非公開にすると出さない
select public.api_publish_results(t.get('p1')::uuid, false);
select t.assert(public.api_competition_state(t.get('p2')::uuid)->'overview'->'previous' = 'null'::jsonb, '非公開にしたら前回の記録は出さない');
select public.api_publish_results(t.get('p1')::uuid, true);
-- キーのない保存では変えない
select public.api_save_competition(t.get('p2')::uuid, t.get('base')::jsonb);
select t.assert(public.api_get_competition_admin(t.get('p2')::uuid)->>'notice' = '7:30 集合', 'キーがなければお知らせは変えない');
select t.assert((public.api_get_competition_admin(t.get('p2')::uuid)->>'auto_status')::boolean = false, 'キーがなければ自動切り替えは変えない');
-- 他人のコンペは前回に選べない
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select t.set('q1', public.api_create_competition('Bのコンペ', t.today() + 5, '')::text);
select t.expect_err(format('select public.api_save_competition(%L, %L::jsonb)', t.get('q1'), jsonb_build_object('name', 'Bのコンペ', 'event_date', t.today() + 5, 'status', 'preparing', 'previous_compe_id', t.get('p1'))), 'invalid_input', '他人のコンペは前回に選べない');
select public.api_delete_competition(t.get('q1')::uuid);
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
-- 開催の自動切り替え：開催日を今日にして、定時の処理を動かす
select public.api_save_competition(t.get('p2')::uuid, t.get('base')::jsonb || jsonb_build_object('event_date', t.today(), 'auto_status', true));
select t.set('p3', public.api_create_competition('自動なし', t.today(), '')::text);
select public.api_save_competition(t.get('p3')::uuid, jsonb_build_object('name', '自動なし', 'event_date', t.today(), 'status', 'preparing', 'auto_status', false));
reset role;
select t.set('v0', (select version::text from app.competitions where id = t.get('p2')::uuid));
select app.auto_status('start');
select t.assert((select status from app.competitions where id = t.get('p2')::uuid) = 'active', '4:15 に準備中なら開催中にする');
select t.assert((select version::text from app.competitions where id = t.get('p2')::uuid) <> t.get('v0'), '自動切り替えで画面の更新を知らせる');
select t.assert((select status from app.competitions where id = t.get('p3')::uuid) = 'preparing', '自動切り替えがオフなら変えない');
select t.assert((select count(*) from app.competitions where status = 'active' and event_date <> t.today() and id = t.get('p1')::uuid) = 0, '開催日でないコンペは変えない');
select app.auto_status('end');
select t.assert((select status from app.competitions where id = t.get('p2')::uuid) = 'finished', '22:15 に終了にする');
select t.assert((select status from app.competitions where id = t.get('p1')::uuid) = 'finished', 'ほかの日のコンペは変えない');
set role authenticated;
select t.login('11111111-1111-1111-1111-111111111111', 'owner@example.com');
-- 前回のコンペを削除すると未選択に戻る
select public.api_delete_competition(t.get('p1')::uuid);
select t.assert(public.api_get_competition_admin(t.get('p2')::uuid)->>'previous_compe_id' is null, '前回のコンペを削除したら未選択');
select public.api_delete_competition(t.get('p2')::uuid);
select public.api_delete_competition(t.get('p3')::uuid);
reset role;

\echo '17. 自動削除'
insert into auth.users (id, email) values ('44444444-4444-4444-4444-444444444444', 'd@example.com');
insert into app.organizers (id, display_name, email, terms_version, last_login_at)
values ('44444444-4444-4444-4444-444444444444', 'D', 'd@example.com', '2026-12-01', now() - interval '400 days');
update app.organizers set last_login_at = now() - interval '400 days' where id = '11111111-1111-1111-1111-111111111111';
update app.competitions set event_date = t.today() - 366 where id = t.get('compe')::uuid;
select app.cleanup();
select t.assert(not exists (select 1 from app.competitions where id = t.get('compe')::uuid), '開催日の1年後を過ぎたコンペは削除');
select t.assert(not exists (select 1 from app.members where compe_id = t.get('compe')::uuid), '参加者も削除');
select t.assert(not exists (select 1 from auth.users where id = '44444444-4444-4444-4444-444444444444'), '1年ログインなし・コンペなしの主催者は削除');
select t.assert(exists (select 1 from auth.users where id = '11111111-1111-1111-1111-111111111111'), '全体管理者は削除されない');
select t.assert(exists (select 1 from app.organizers where id = '22222222-2222-2222-2222-222222222222'), '最近ログインした主催者は残る');

\echo '18. 退会'
set role authenticated;
select t.login('22222222-2222-2222-2222-222222222222', 'b@example.com');
select public.api_delete_organizer();
reset role;
select t.assert(not exists (select 1 from auth.users where id = '22222222-2222-2222-2222-222222222222'), '退会でAuthのユーザーも削除');
select t.assert(not exists (select 1 from app.competitions where name in ('2件目', '3件目')), '退会でコンペも削除');

\echo 'すべてのテストに合格しました'
