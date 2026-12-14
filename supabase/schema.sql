-- =====================================================================
-- Competta（ゴルフコンペアプリ 公開版）データベース定義
-- Supabase の SQL Editor に貼り付けて実行する。何度実行しても壊れない（既存データは残る）
--
-- 方針（要件定義書 6〜7章）
--  * テーブルはすべて app スキーマ（Supabase の API からは直接見えない。RLS有効・ポリシーなし）
--  * 画面からの操作はすべて public.api_* 関数（SECURITY DEFINER）経由
--  * 主催者：Supabase Auth（Googleログイン）。関数の中で auth.uid() / auth.jwt() で本人確認
--  * 参加者：招待URL＋（任意で）コンペ共通パスワードで入り、コンペ単位の独自トークンを持つ
--  * 全体管理者のメールアドレスはこのファイルに書かない（SQL Editor で app.settings に直接登録）
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app;

-- ---------------------------------------------------------------------
-- テーブル
-- ---------------------------------------------------------------------

-- 全体設定（1行だけ）。上限値はここを書き換えれば変えられる
create table if not exists app.settings (
  id                    boolean primary key default true check (id),
  recruiting            boolean not null default true,     -- 主催者の新規登録を受け付けるか
  max_organizers        int  not null default 100,
  max_open_compes       int  not null default 10,          -- 主催者1人あたりの準備中・開催中コンペ
  max_members           int  not null default 100,         -- 1コンペの参加者
  max_groups            int  not null default 30,
  max_custom_penalties  int  not null default 10,
  max_compes_per_day    int  not null default 20,          -- 主催者1人あたりのコンペ作成数（日本時間の1日）
  max_checklist_items   int  not null default 30,          -- 準備チェックリストの項目数（基本設定・コンペごと）
  max_roster            int  not null default 200,         -- ハンデの名簿の人数（主催者1人あたり）
  admin_emails          text[] not null default '{}',      -- 全体管理者（SQL Editor で登録）
  terms_version         text not null default '2026-12-01',
  contact_enabled       boolean not null default false,
  contact_url           text not null default ''
);
insert into app.settings (id) values (true) on conflict (id) do nothing;
alter table app.settings add column if not exists max_checklist_items int not null default 30;
alter table app.settings add column if not exists max_roster int not null default 200;

-- 主催者（Supabase Auth のユーザーと1対1）
create table if not exists app.organizers (
  id             uuid primary key references auth.users(id) on delete cascade,
  display_name   text not null check (char_length(display_name) between 1 and 40),
  email          text not null default '',
  status         text not null default 'active' check (status in ('active', 'suspended')),
  terms_version  text not null,
  agreed_at      timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  last_login_at  timestamptz not null default now()
);

create table if not exists app.competitions (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references app.organizers(id) on delete cascade,
  name               text not null check (char_length(name) between 1 and 80),
  event_date         date not null,
  course             text not null default '' check (char_length(course) <= 80),
  status             text not null default 'preparing' check (status in ('preparing', 'active', 'finished')),
  local_rules        text not null default '' check (char_length(local_rules) <= 2000),
  public_token       text not null unique,       -- ダッシュボードURL用
  invite_token       text not null unique,       -- 招待URL用
  invite_version     int  not null default 1,    -- 招待URLを再発行すると増え、古い参加トークンが無効になる
  join_mode          text not null default 'password' check (join_mode in ('password', 'none')),
  -- 共通パスワードは主催者が案内文で再表示できるよう、そのまま保存する（app スキーマ内。主催者にだけ返す）
  join_password      text not null default '' check (char_length(join_password) <= 20),
  version            bigint not null default 1,
  show_longest       boolean not null default true,
  show_nearest       boolean not null default true,
  hidden_penalties   text[] not null default '{}',
  olympic_enabled    boolean not null default false,
  olympic_sand       boolean not null default true,
  olympic_kuzutetsu  boolean not null default true,
  created_at         timestamptz not null default now()
);
create index if not exists competitions_owner_idx on app.competitions(owner_id);
-- 準備チェックリスト（4.10）：使うか（既定は使わない）、一度作ったか（作ったあとは「使わない」でも消さずに隠す）
alter table app.competitions add column if not exists checklist_enabled boolean not null default false;
alter table app.competitions add column if not exists checklist_created boolean not null default false;
alter table app.organizers add column if not exists checklist_saved boolean not null default false;
-- スコアと表彰式（4.11）：使うか（既定は使わない）、結果を公開したか、飛び賞の順位
alter table app.competitions add column if not exists scoring_enabled boolean not null default false;
alter table app.competitions add column if not exists results_published boolean not null default false;
alter table app.competitions add column if not exists tobi_ranks int[] not null default '{5,10,15,20,25,30}';
-- コンペのホームの「次にやること」用：招待URL・案内文を最初にコピーした日時
alter table app.competitions add column if not exists invite_shared_at timestamptz;
create index if not exists competitions_event_date_idx on app.competitions(event_date);
-- コンペ概要・コース情報・開催の自動制御・後半ホールの表示（4.12）
alter table app.competitions add column if not exists notice text not null default ''
  check (char_length(notice) <= 500);
alter table app.competitions add column if not exists course_url text not null default ''
  check (char_length(course_url) <= 300 and (course_url = '' or course_url ~ '^https://[^[:space:]]+$'));
alter table app.competitions add column if not exists access_url text not null default ''
  check (char_length(access_url) <= 300 and (access_url = '' or access_url ~ '^https://[^[:space:]]+$'));
alter table app.competitions add column if not exists previous_compe_id uuid
  references app.competitions(id) on delete set null;
alter table app.competitions add column if not exists auto_status boolean not null default true;
alter table app.competitions add column if not exists back_restart boolean not null default false;

create table if not exists app.groups (
  id          uuid primary key default gen_random_uuid(),
  compe_id    uuid not null references app.competitions(id) on delete cascade,
  number      int  not null check (number between 1 and 99),
  start_time  text not null default '' check (char_length(start_time) <= 10),
  olympic_on  boolean not null default true,
  unique (compe_id, number)
);

-- 参加者（名前だけ。アカウントは持たない）
create table if not exists app.members (
  id        uuid primary key default gen_random_uuid(),
  compe_id  uuid not null references app.competitions(id) on delete cascade,
  name      text not null check (char_length(name) between 1 and 30),
  group_id  uuid references app.groups(id) on delete set null,
  sort      int  not null default 0,
  unique (compe_id, name)
);
create index if not exists members_compe_idx on app.members(compe_id);
-- スコアと表彰式（4.11）：固定ハンデ（小数1桁、プラスハンデはマイナスの値）とラウンド後の前半・後半の合計
alter table app.members add column if not exists handicap numeric(3,1) check (handicap between -10 and 54);
alter table app.members add column if not exists score_front int check (score_front between 1 and 99);
alter table app.members add column if not exists score_back int check (score_back between 1 and 99);
alter table app.members add column if not exists withdrawn boolean not null default false;
-- 2026-11-28 名前の上限を30文字に変更（作成済みのデータベースにも反映する）
alter table app.members drop constraint if exists members_name_check;
alter table app.members add constraint members_name_check check (char_length(name) between 1 and 30);

-- 参加者のログイン（トークンは sha256 で保存）。有効期限は開催日から毎回計算する
create table if not exists app.member_sessions (
  token_hash      text primary key,
  compe_id        uuid not null references app.competitions(id) on delete cascade,
  member_id       uuid not null references app.members(id) on delete cascade,
  invite_version  int  not null,
  created_at      timestamptz not null default now()
);
create index if not exists member_sessions_compe_idx on app.member_sessions(compe_id);

-- 共通パスワードの総当たり対策（コンペ単位、F-19）
create table if not exists app.join_attempts (
  compe_id      uuid primary key references app.competitions(id) on delete cascade,
  consecutive   int  not null default 0,
  total         int  not null default 0,
  locked_until  timestamptz,
  blocked       boolean not null default false
);

create table if not exists app.hole_settings (
  compe_id  uuid not null references app.competitions(id) on delete cascade,
  hole      int  not null check (hole between 1 and 18),
  kind      text not null check (kind in ('english', 'longest', 'nearest')),
  primary key (compe_id, hole, kind)
);

-- compe_id が null の行は全コンペ共通の標準の罰
create table if not exists app.penalty_types (
  id            uuid primary key default gen_random_uuid(),
  compe_id      uuid references app.competitions(id) on delete cascade,
  code          text unique,
  name          text not null check (char_length(name) between 1 and 30),
  sort          int  not null default 0,
  english_only  boolean not null default false,
  hidden        boolean not null default false
);

-- updated_by は入力した人の名前（参加者名、または「主催者」）をそのまま残す
create table if not exists app.penalty_counts (
  compe_id         uuid not null references app.competitions(id) on delete cascade,
  member_id        uuid not null references app.members(id) on delete cascade,
  hole             int  not null check (hole between 1 and 18),
  penalty_type_id  uuid not null references app.penalty_types(id) on delete cascade,
  count            int  not null default 0 check (count >= 0),
  updated_by       text not null default '',
  updated_at       timestamptz not null default now(),
  primary key (compe_id, member_id, hole, penalty_type_id)
);

create table if not exists app.contest_leaders (
  compe_id    uuid not null references app.competitions(id) on delete cascade,
  hole        int  not null check (hole between 1 and 18),
  kind        text not null check (kind in ('longest', 'nearest')),
  member_id   uuid references app.members(id) on delete set null,
  updated_by  text not null default '',
  updated_at  timestamptz not null default now(),
  primary key (compe_id, hole, kind)
);

-- state: diamond＝グリーン外からチップイン / ranked＝遠い順の順位あり / giveup＝ギブアップ
create table if not exists app.olympic_results (
  compe_id    uuid not null references app.competitions(id) on delete cascade,
  hole        int  not null check (hole between 1 and 18),
  member_id   uuid not null references app.members(id) on delete cascade,
  state       text not null check (state in ('diamond', 'ranked', 'giveup')),
  rank        int  check (rank between 1 and 4),
  made        boolean not null default false,
  sand        boolean not null default false,
  updated_by  text not null default '',
  updated_at  timestamptz not null default now(),
  primary key (compe_id, hole, member_id)
);

-- 入力ログ。参加者が削除・改名されても読めるよう、名前をそのまま残す
create table if not exists app.audit_logs (
  id           bigserial primary key,
  compe_id     uuid not null references app.competitions(id) on delete cascade,
  at           timestamptz not null default now(),
  actor_name   text not null default '',
  target_name  text,
  hole         int,
  item         text not null,
  before_val   text,
  after_val    text
);
create index if not exists audit_logs_compe_idx on app.audit_logs(compe_id, at desc);

-- ハンデの名簿（主催者ごと。4.11）
create table if not exists app.roster (
  id           uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references app.organizers(id) on delete cascade,
  sort         int  not null,
  name         text not null check (char_length(name) between 1 and 30),
  handicap     numeric(3,1) check (handicap between -10 and 54),
  unique (organizer_id, name)
);

-- 準備チェックリスト：主催者の基本設定（ひな形）。期限は開催日からの日数（マイナスは前、null は期限なし）
create table if not exists app.checklist_templates (
  id           uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references app.organizers(id) on delete cascade,
  sort         int  not null,
  name         text not null check (char_length(name) between 1 and 40),
  memo         text not null default '' check (char_length(memo) <= 200),
  offset_days  int  check (offset_days between -365 and 365)
);
create index if not exists checklist_templates_org_idx on app.checklist_templates(organizer_id, sort);

-- 準備チェックリスト：コンペごとの項目
--   due_mode: offset（開催日からの日数。開催日を変えると動く）/ date（日付で指定）/ none（期限なし）
create table if not exists app.checklist_items (
  id           uuid primary key default gen_random_uuid(),
  compe_id     uuid not null references app.competitions(id) on delete cascade,
  sort         int  not null,
  name         text not null check (char_length(name) between 1 and 40),
  memo         text not null default '' check (char_length(memo) <= 200),
  due_mode     text not null default 'none' check (due_mode in ('offset', 'date', 'none')),
  offset_days  int  check (offset_days between -365 and 365),
  due_date     date,
  checked_at   timestamptz,
  check ((due_mode = 'offset') = (offset_days is not null)),
  check ((due_mode = 'date') = (due_date is not null))
);
create index if not exists checklist_items_compe_idx on app.checklist_items(compe_id, sort);

-- 標準の罰（全コンペ共通）
insert into app.penalty_types (compe_id, code, name, sort, english_only) values
  (null, 'pond',    '池ポチャ',     10, false),
  (null, 'ob',      'OB',           20, false),
  (null, 'putt3',   '3パット',      30, false),
  (null, 'english', '英語禁止発話', 40, true)
on conflict (code) do nothing;

-- RLS を有効化（ポリシーなし＝API から直接は一切読めない）
do $$
declare t text;
begin
  foreach t in array array['settings', 'organizers', 'competitions', 'groups', 'members', 'member_sessions',
                           'join_attempts', 'hole_settings', 'penalty_types', 'penalty_counts',
                           'contest_leaders', 'olympic_results', 'audit_logs',
                           'checklist_templates', 'checklist_items', 'roster'] loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 内部用の関数（app スキーマ、画面からは呼べない）
-- ---------------------------------------------------------------------
create or replace function app.err(p_code text) returns void
language plpgsql as $$
begin
  raise exception '%', p_code using errcode = 'P0001';
end $$;

create or replace function app.hash_token(p_token text) returns text
language sql immutable as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

create or replace function app.new_token(p_bytes int default 24) returns text
language sql volatile as $$
  select encode(extensions.gen_random_bytes(p_bytes), 'hex')
$$;

-- 数字4桁の共通パスワード
create or replace function app.new_join_password() returns text
language sql volatile as $$
  select lpad((((get_byte(b, 0) << 16) | (get_byte(b, 1) << 8) | get_byte(b, 2)) % 10000)::text, 4, '0')
    from (select extensions.gen_random_bytes(3) as b) x
$$;

create or replace function app.today_jst() returns date
language sql stable as $$
  select (now() at time zone 'Asia/Tokyo')::date
$$;

create or replace function app.cfg() returns app.settings
language sql stable security definer set search_path = app, public, extensions as $$
  select * from app.settings where id
$$;

-- 参加者のログインが使える最終日（開催日の3日後。この日の23:59 日本時間まで）
create or replace function app.member_last_day(c app.competitions) returns date
language sql immutable as $$
  select c.event_date + 3
$$;

create or replace function app.get_compe(p_id uuid) returns app.competitions
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  select * into c from app.competitions where id = p_id;
  if not found then perform app.err('not_found'); end if;
  return c;
end $$;

create or replace function app.bump(p_compe uuid) returns bigint
language sql security definer set search_path = app, public, extensions as $$
  update app.competitions set version = version + 1 where id = p_compe returning version
$$;

-- 全体管理者か（Googleでログインし、メールが admin_emails に入っている）
create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = app, public, extensions as $$
  select auth.uid() is not null
     and coalesce(auth.jwt()->'app_metadata'->>'provider', '') = 'google'
     and lower(coalesce(auth.jwt()->>'email', '')) <> ''
     and lower(auth.jwt()->>'email') = any(select lower(x) from unnest((app.cfg()).admin_emails) x)
$$;

-- ログイン中の主催者（有効な人だけ）
create or replace function app.require_organizer() returns app.organizers
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers;
begin
  if auth.uid() is null then perform app.err('not_authenticated'); end if;
  select * into o from app.organizers where id = auth.uid();
  if not found then perform app.err('not_registered'); end if;
  if o.status <> 'active' then perform app.err('suspended'); end if;
  return o;
end $$;

create or replace function app.require_admin() returns void
language plpgsql security definer set search_path = app, public, extensions as $$
begin
  if not app.is_admin() then perform app.err('forbidden'); end if;
end $$;

-- 自分のコンペを取り出す（他人のコンペは forbidden）
create or replace function app.own_compe(p_id uuid) returns app.competitions
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers; c app.competitions;
begin
  o := app.require_organizer();
  c := app.get_compe(p_id);
  if c.owner_id <> o.id then perform app.err('forbidden'); end if;
  return c;
end $$;

-- 入力する人。参加トークンがあれば参加者、なければログイン中の主催者（自分のコンペのみ）
--   kind: 'owner' | 'member'、name: ログに残す名前
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                  where n.nspname = 'app' and t.typname = 'actor') then
    create type app.actor as (kind text, member_id uuid, name text);
  end if;
end $$;

create or replace function app.resolve_actor(p_compe app.competitions, p_token text) returns app.actor
language plpgsql security definer set search_path = app, public, extensions as $$
declare a app.actor; s app.member_sessions; m app.members; o app.organizers;
begin
  if p_token is not null and p_token <> '' then
    select * into s from app.member_sessions where token_hash = app.hash_token(p_token);
    if not found or s.compe_id <> p_compe.id or s.invite_version <> p_compe.invite_version
       or app.today_jst() > app.member_last_day(p_compe) then
      perform app.err('not_authenticated');
    end if;
    select * into m from app.members where id = s.member_id;
    a.kind := 'member'; a.member_id := m.id; a.name := m.name;
    return a;
  end if;
  if auth.uid() is null then perform app.err('not_authenticated'); end if;
  o := app.require_organizer();
  if p_compe.owner_id <> o.id then perform app.err('forbidden'); end if;
  a.kind := 'owner'; a.member_id := null; a.name := '主催者（' || o.display_name || '）';
  return a;
end $$;

-- 入力画面とダッシュボードで使う「コンペの中身」
-- ラウンド後の結果（主催者用と、公開後の表彰式用）
create or replace function app.scores_json(c app.competitions) returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('member_id', m.id, 'front', m.score_front, 'back', m.score_back,
                                               'withdrawn', m.withdrawn)
                            order by m.sort, m.name), '[]'::jsonb)
    from app.members m where m.compe_id = c.id
$$;

create or replace function app.compe_body(c app.competitions) returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select jsonb_build_object(
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'number', g.number, 'start_time', g.start_time,
                                          'olympic_on', g.olympic_on)
                       order by g.number)
        from app.groups g where g.compe_id = c.id), '[]'::jsonb),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', m.id, 'name', m.name, 'group_id', m.group_id,
                                          'handicap', case when c.scoring_enabled then m.handicap end)
                       order by g.number nulls last, m.sort, m.name)
        from app.members m
        left join app.groups g on g.id = m.group_id
       where m.compe_id = c.id), '[]'::jsonb),
    'penalty_types', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'english_only', t.english_only,
                                          'custom', t.compe_id is not null,
                                          'visible', case when t.compe_id is null
                                                          then not (t.code = any(c.hidden_penalties))
                                                          else not t.hidden end)
                       order by t.sort, t.name)
        from app.penalty_types t where t.compe_id is null or t.compe_id = c.id), '[]'::jsonb),
    'holes', jsonb_build_object(
      'english', coalesce((select jsonb_agg(h.hole order by h.hole) from app.hole_settings h
                            where h.compe_id = c.id and h.kind = 'english'), '[]'::jsonb),
      'longest', coalesce((select jsonb_agg(h.hole order by h.hole) from app.hole_settings h
                            where h.compe_id = c.id and h.kind = 'longest'), '[]'::jsonb),
      'nearest', coalesce((select jsonb_agg(h.hole order by h.hole) from app.hole_settings h
                            where h.compe_id = c.id and h.kind = 'nearest'), '[]'::jsonb),
      'back_restart', c.back_restart),
    'counts', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', pc.member_id, 'hole', pc.hole,
                                          'type_id', pc.penalty_type_id, 'count', pc.count,
                                          'updated_by', pc.updated_by))
        from app.penalty_counts pc where pc.compe_id = c.id and pc.count > 0), '[]'::jsonb),
    'leaders', coalesce((
      select jsonb_agg(jsonb_build_object('hole', l.hole, 'kind', l.kind, 'member_id', l.member_id,
                                          'updated_by', l.updated_by))
        from app.contest_leaders l where l.compe_id = c.id), '[]'::jsonb),
    'display', jsonb_build_object('longest', c.show_longest, 'nearest', c.show_nearest),
    'olympic', jsonb_build_object('enabled', c.olympic_enabled, 'sand', c.olympic_sand,
                                  'kuzutetsu', c.olympic_kuzutetsu),
    'olympic_results', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.member_id, 'hole', o.hole, 'state', o.state,
                                          'rank', o.rank, 'made', o.made, 'sand', o.sand,
                                          'updated_by', o.updated_by))
        from app.olympic_results o where o.compe_id = c.id), '[]'::jsonb),
    -- スコアと表彰式：結果（前半・後半）は主催者が公開したあとだけ返す
    'scoring', jsonb_build_object(
      'enabled', c.scoring_enabled, 'published', c.scoring_enabled and c.results_published,
      'tobi', to_jsonb(c.tobi_ranks),
      'scores', case when c.scoring_enabled and c.results_published then app.scores_json(c) end)
  )
$$;

-- 準備チェックリストの期限（なければ null）
create or replace function app.checklist_due(c app.competitions, i app.checklist_items) returns date
language sql immutable as $$
  select case i.due_mode when 'offset' then c.event_date + i.offset_days when 'date' then i.due_date end
$$;

-- 既定の9項目（主催者が基本設定を保存していないときに使う）
create or replace function app.default_checklist() returns jsonb
language sql immutable as $$
  select '[
    {"name": "日程を決めてコースを予約する", "memo": "", "offset_days": -60},
    {"name": "案内を送って出欠を取る", "memo": "", "offset_days": -45},
    {"name": "出欠を締め切る・参加費と賞品の予算を決める", "memo": "", "offset_days": -30},
    {"name": "組合せとルール（ドラコン・ニアピンの対象ホールなど）を決める", "memo": "", "offset_days": -14},
    {"name": "賞品をそろえる・最終の人数をコースに伝える", "memo": "", "offset_days": -7},
    {"name": "Competta に参加者を登録して招待URLを送る", "memo": "", "offset_days": -3},
    {"name": "組合せ・連絡先・雨の日の判断方法を送る", "memo": "", "offset_days": -1},
    {"name": "受付・表彰式", "memo": "", "offset_days": 0},
    {"name": "結果とお礼を送る・会計を締める", "memo": "", "offset_days": null}
  ]'::jsonb
$$;

-- 主催者の基本設定（保存していなければ既定の9項目）
create or replace function app.checklist_template_of(p_org uuid) returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select case when (select checklist_saved from app.organizers where id = p_org) then
    coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'memo', t.memo, 'offset_days', t.offset_days)
                               order by t.sort)
                from app.checklist_templates t where t.organizer_id = p_org), '[]'::jsonb)
  else app.default_checklist() end
$$;

-- コンペのチェックリストを（まだなければ）基本設定から作る
create or replace function app.ensure_checklist(c app.competitions) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare e jsonb; i int := 0;
begin
  if c.checklist_created then return; end if;
  for e in select * from jsonb_array_elements(app.checklist_template_of(c.owner_id)) loop
    i := i + 1;
    insert into app.checklist_items (compe_id, sort, name, memo, due_mode, offset_days)
    values (c.id, i, e->>'name', coalesce(e->>'memo', ''),
            case when e->'offset_days' is null or jsonb_typeof(e->'offset_days') = 'null' then 'none' else 'offset' end,
            (e->>'offset_days')::int);
  end loop;
  update app.competitions set checklist_created = true where id = c.id;
end $$;

-- 項目名とメモの検査（名前1〜40文字、メモ200文字まで）
create or replace function app.check_checklist_text(p_name text, p_memo text) returns void
language plpgsql immutable as $$
begin
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 40 or char_length(coalesce(p_memo, '')) > 200 then
    perform app.err('invalid_input');
  end if;
end $$;

-- コンペ概要（4.12）：お知らせ・コースのURLと、前回の記録（準備中の間だけ。選んだコンペの結果が公開済みのときだけ）
create or replace function app.overview_json(c app.competitions) returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select jsonb_build_object(
    'notice', c.notice, 'course_url', c.course_url, 'access_url', c.access_url,
    'previous', (select jsonb_build_object('name', p.name, 'event_date', p.event_date, 'body', app.compe_body(p))
                   from app.competitions p
                  where c.status = 'preparing' and p.id = c.previous_compe_id and p.owner_id = c.owner_id
                    and p.scoring_enabled and p.results_published))
$$;

create or replace function app.compe_summary(c app.competitions) returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'event_date', c.event_date, 'course', c.course, 'status', c.status,
    'course_url', c.course_url, 'access_url', c.access_url,
    'delete_on', (c.event_date + interval '1 year')::date,
    'members', (select count(*) from app.members m where m.compe_id = c.id),
    'invite_shared', c.invite_shared_at is not null,
    'scoring', case when c.scoring_enabled then jsonb_build_object(
      'published', c.results_published,
      'entered', (select count(*) from app.members m where m.compe_id = c.id
                   and (m.withdrawn or (m.score_front is not null and m.score_back is not null)))) end,
    'checklist', case when c.checklist_enabled then (
      select jsonb_build_object(
               'total', count(*),
               'remaining', count(*) filter (where i.checked_at is null),
               'overdue', count(*) filter (where i.checked_at is null and app.checklist_due(c, i) < app.today_jst()))
        from app.checklist_items i where i.compe_id = c.id) end)
$$;

-- 準備中・開催中のコンペ数
create or replace function app.open_compe_count(p_owner uuid) returns int
language sql stable security definer set search_path = app, public, extensions as $$
  select count(*)::int from app.competitions where owner_id = p_owner and status in ('preparing', 'active')
$$;

-- 主催者の新規登録を受け付けているか
create or replace function app.recruiting_open() returns boolean
language sql stable security definer set search_path = app, public, extensions as $$
  select (app.cfg()).recruiting and (select count(*) from app.organizers) < (app.cfg()).max_organizers
$$;

-- 毎日の自動削除（F-38〜F-41）
create or replace function app.cleanup() returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare v_compes int; v_sessions int; v_orgs int;
begin
  -- 開催日の1年後を過ぎたコンペ（関連データは cascade で消える）
  delete from app.competitions where event_date + interval '1 year' < app.today_jst();
  get diagnostics v_compes = row_count;
  -- 期限切れの参加者ログイン
  delete from app.member_sessions s using app.competitions c
   where c.id = s.compe_id
     and (app.today_jst() > app.member_last_day(c) or s.invite_version <> c.invite_version);
  get diagnostics v_sessions = row_count;
  -- 最後のログインから1年たち、コンペが残っていない主催者（全体管理者は除く）
  delete from auth.users u
   using app.organizers o
   where o.id = u.id
     and o.last_login_at < now() - interval '1 year'
     and not exists (select 1 from app.competitions c where c.owner_id = o.id)
     and not (lower(o.email) = any(select lower(x) from unnest((app.cfg()).admin_emails) x));
  get diagnostics v_orgs = row_count;
  return jsonb_build_object('competitions', v_compes, 'member_sessions', v_sessions, 'organizers', v_orgs);
end $$;

-- ---------------------------------------------------------------------
-- 公開情報（ログイン不要）
-- ---------------------------------------------------------------------
create or replace function public.api_public_settings() returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select jsonb_build_object(
    'recruiting_open', app.recruiting_open(),
    'terms_version', (app.cfg()).terms_version,
    'contact_url', case when (app.cfg()).contact_enabled then (app.cfg()).contact_url else '' end)
$$;

-- ---------------------------------------------------------------------
-- 主催者のアカウント
-- ---------------------------------------------------------------------

-- ログイン直後に呼ぶ。登録状況を返し、最終ログイン日時を更新する
create or replace function public.api_organizer_me() returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers;
begin
  if auth.uid() is null then perform app.err('not_authenticated'); end if;
  select * into o from app.organizers where id = auth.uid();
  if not found then
    return jsonb_build_object('status', 'unregistered', 'is_admin', app.is_admin(),
                              'recruiting_open', app.recruiting_open() or app.is_admin(),
                              'terms_version', (app.cfg()).terms_version,
                              'suggested_name', left(coalesce(auth.jwt()->'user_metadata'->>'full_name',
                                                              auth.jwt()->'user_metadata'->>'name', ''), 40));
  end if;
  update app.organizers set last_login_at = now(), email = coalesce(auth.jwt()->>'email', email)
   where id = o.id;
  return jsonb_build_object('status', o.status, 'is_admin', app.is_admin(),
                            'organizer', jsonb_build_object('id', o.id, 'display_name', o.display_name,
                                                            'email', o.email));
end $$;

-- 主催者登録（規約に同意）。全体管理者は募集停止中・上限でも登録できる
create or replace function public.api_register_organizer(p_display_name text, p_terms_version text) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
begin
  if auth.uid() is null then perform app.err('not_authenticated'); end if;
  if exists (select 1 from app.organizers where id = auth.uid()) then perform app.err('already_registered'); end if;
  if char_length(trim(coalesce(p_display_name, ''))) not between 1 and 40 then perform app.err('invalid_input'); end if;
  if p_terms_version is distinct from (app.cfg()).terms_version then perform app.err('terms_outdated'); end if;
  -- 同時登録で上限を超えないよう、設定行をロックしてから数える
  perform 1 from app.settings where id for update;
  if not app.is_admin() and not app.recruiting_open() then perform app.err('recruiting_closed'); end if;
  insert into app.organizers (id, display_name, email, terms_version)
  values (auth.uid(), trim(p_display_name), coalesce(auth.jwt()->>'email', ''), p_terms_version);
end $$;

create or replace function public.api_update_organizer(p_display_name text) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers;
begin
  o := app.require_organizer();
  if char_length(trim(coalesce(p_display_name, ''))) not between 1 and 40 then perform app.err('invalid_input'); end if;
  update app.organizers set display_name = trim(p_display_name) where id = o.id;
end $$;

-- 退会：主催者のコンペと関連データ、Supabase Auth のユーザーをすべて削除する
-- 停止中の主催者も退会はできる
create or replace function public.api_delete_organizer() returns void
language plpgsql security definer set search_path = app, public, extensions as $$
begin
  if auth.uid() is null then perform app.err('not_authenticated'); end if;
  if not exists (select 1 from app.organizers where id = auth.uid()) then perform app.err('not_registered'); end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ---------------------------------------------------------------------
-- 主催者のコンペ管理
-- ---------------------------------------------------------------------
create or replace function public.api_my_competitions() returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers;
begin
  o := app.require_organizer();
  return jsonb_build_object(
    'competitions', coalesce((
      select jsonb_agg(app.compe_summary(c) order by c.event_date desc, c.created_at desc)
        from app.competitions c where c.owner_id = o.id), '[]'::jsonb),
    'open_count', app.open_compe_count(o.id),
    'max_open', (app.cfg()).max_open_compes);
end $$;

drop function if exists public.api_create_competition(text, date, text);
create or replace function public.api_create_competition(p_name text, p_event_date date, p_course text,
                                                         p_checklist boolean default false) returns uuid
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers; v_id uuid; s app.settings := app.cfg(); c app.competitions;
begin
  o := app.require_organizer();
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 80 or p_event_date is null
     or char_length(trim(coalesce(p_course, ''))) > 80 then
    perform app.err('invalid_input');
  end if;
  -- 同じ主催者の同時作成で上限を超えないようにロック
  perform 1 from app.organizers where id = o.id for update;
  if app.open_compe_count(o.id) >= s.max_open_compes then perform app.err('limit_open_compes'); end if;
  if (select count(*) from app.competitions
       where owner_id = o.id and (created_at at time zone 'Asia/Tokyo')::date = app.today_jst())
     >= s.max_compes_per_day then
    perform app.err('limit_daily_compes');
  end if;
  insert into app.competitions (owner_id, name, event_date, course, public_token, invite_token, join_password)
  values (o.id, trim(p_name), p_event_date, trim(coalesce(p_course, '')),
          app.new_token(18), app.new_token(18), app.new_join_password())
  returning id into v_id;
  if coalesce(p_checklist, false) then
    update app.competitions set checklist_enabled = true where id = v_id returning * into c;
    perform app.ensure_checklist(c);
  end if;
  return v_id;
end $$;

create or replace function public.api_delete_competition(p_id uuid) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  delete from app.competitions where id = c.id;
end $$;

create or replace function public.api_get_competition_admin(p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; j app.join_attempts;
begin
  c := app.own_compe(p_id);
  select * into j from app.join_attempts where compe_id = c.id;
  return jsonb_build_object(
    'id', c.id, 'name', c.name, 'event_date', c.event_date, 'course', c.course,
    'status', c.status, 'local_rules', c.local_rules, 'public_token', c.public_token,
    'invite_token', c.invite_token, 'join_mode', c.join_mode, 'join_password', c.join_password,
    'checklist_enabled', c.checklist_enabled, 'scoring_enabled', c.scoring_enabled,
    'notice', c.notice, 'course_url', c.course_url, 'access_url', c.access_url,
    'previous_compe_id', c.previous_compe_id, 'auto_status', c.auto_status,
    'previous_candidates', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'event_date', p.event_date)
                       order by p.event_date desc, p.created_at desc)
        from app.competitions p
       where p.owner_id = c.owner_id and p.id <> c.id and p.scoring_enabled and p.results_published), '[]'::jsonb),
    'join_blocked', coalesce(j.blocked, false),
    'member_last_day', app.member_last_day(c),
    'delete_on', (c.event_date + interval '1 year')::date,
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object('number', g.number, 'start_time', g.start_time) order by g.number)
        from app.groups g where g.compe_id = c.id), '[]'::jsonb),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name,
               'group', (select g.number from app.groups g where g.id = m.group_id),
               'has_data', exists (select 1 from app.penalty_counts pc where pc.member_id = m.id and pc.count > 0)
                        or exists (select 1 from app.olympic_results r where r.member_id = m.id)
                        or exists (select 1 from app.contest_leaders l where l.member_id = m.id))
             order by m.sort, m.name)
        from app.members m where m.compe_id = c.id), '[]'::jsonb),
    'holes', (app.compe_body(c))->'holes',
    'custom_penalties', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name, 'hidden', t.hidden,
               'used', (select coalesce(sum(pc.count), 0) from app.penalty_counts pc where pc.penalty_type_id = t.id))
             order by t.sort)
        from app.penalty_types t where t.compe_id = c.id), '[]'::jsonb),
    'standard_penalties', coalesce((
      select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name,
                                          'hidden', t.code = any(c.hidden_penalties)) order by t.sort)
        from app.penalty_types t where t.compe_id is null), '[]'::jsonb),
    'display', jsonb_build_object('longest', c.show_longest, 'nearest', c.show_nearest),
    'olympic', jsonb_build_object('enabled', c.olympic_enabled, 'sand', c.olympic_sand,
                                  'kuzutetsu', c.olympic_kuzutetsu),
    'limits', jsonb_build_object('members', (app.cfg()).max_members, 'groups', (app.cfg()).max_groups,
                                 'custom_penalties', (app.cfg()).max_custom_penalties)
  );
end $$;

-- コンペ設定をまとめて保存
-- p_data = { name, event_date, course, status, local_rules,
--            groups:  [{number, start_time}],
--            members: [{id?: uuid, name, group?: int}]   ← 並び順のとおり保存。リストにない人は削除（記録も消える）
--            holes:   {english: [int], longest: [int], nearest: [int]},
--            custom_penalties: [{id?: uuid, name, hidden}],
--            display: {longest, nearest, hidden_standard: [code]},
--            olympic: {enabled, sand, kuzutetsu} }
create or replace function public.api_save_competition(p_id uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare
  c app.competitions; s app.settings := app.cfg();
  e jsonb; k text; h jsonb; i int := 0; v_id uuid; v_gid uuid; v_name text;
  v_keep uuid[] := '{}'; v_numbers int[] := '{}'; v_status text;
begin
  c := app.own_compe(p_id);
  v_status := coalesce(p_data->>'status', '');
  if char_length(trim(coalesce(p_data->>'name', ''))) not between 1 and 80
     or (p_data->>'event_date') is null
     or char_length(trim(coalesce(p_data->>'course', ''))) > 80
     or char_length(coalesce(p_data->>'local_rules', '')) > 2000
     or char_length(coalesce(p_data->>'notice', '')) > 500
     or v_status not in ('preparing', 'active', 'finished') then
    perform app.err('invalid_input');
  end if;
  if coalesce(trim(p_data->>'course_url'), '') !~ '^(https://[^[:space:]]+)?$'
     or coalesce(trim(p_data->>'access_url'), '') !~ '^(https://[^[:space:]]+)?$'
     or char_length(trim(coalesce(p_data->>'course_url', ''))) > 300
     or char_length(trim(coalesce(p_data->>'access_url', ''))) > 300 then
    perform app.err('invalid_url');
  end if;
  -- 前回の記録：自分のほかのコンペで、結果を公開したものだけ
  if nullif(p_data->>'previous_compe_id', '') is not null and not exists (
       select 1 from app.competitions p
        where p.id = (p_data->>'previous_compe_id')::uuid and p.owner_id = c.owner_id and p.id <> c.id
          and p.scoring_enabled and p.results_published) then
    perform app.err('invalid_input');
  end if;
  -- 終了したコンペを準備中・開催中に戻すときも上限を守る
  if c.status = 'finished' and v_status <> 'finished'
     and app.open_compe_count(c.owner_id) >= s.max_open_compes then
    perform app.err('limit_open_compes');
  end if;
  if jsonb_array_length(coalesce(p_data->'groups', '[]')) > s.max_groups then perform app.err('limit_groups'); end if;
  if jsonb_array_length(coalesce(p_data->'members', '[]')) > s.max_members then perform app.err('limit_members'); end if;
  if jsonb_array_length(coalesce(p_data->'custom_penalties', '[]')) > s.max_custom_penalties then
    perform app.err('limit_custom_penalties');
  end if;

  -- 機能のオン・オフ（設定画面の保存でまとめて変える。キーがなければ変えない）
  if p_data ? 'checklist_enabled' then
    update app.competitions set checklist_enabled = coalesce((p_data->>'checklist_enabled')::boolean, false)
     where id = c.id returning * into c;
    if c.checklist_enabled then perform app.ensure_checklist(c); end if;
  end if;
  if p_data ? 'scoring_enabled' then
    update app.competitions set scoring_enabled = coalesce((p_data->>'scoring_enabled')::boolean, false) where id = c.id;
  end if;

  update app.competitions
     set name = trim(p_data->>'name'),
         event_date = (p_data->>'event_date')::date,
         course = trim(coalesce(p_data->>'course', '')),
         status = v_status,
         local_rules = coalesce(p_data->>'local_rules', ''),
         notice = case when p_data ? 'notice' then coalesce(p_data->>'notice', '') else notice end,
         course_url = case when p_data ? 'course_url' then trim(coalesce(p_data->>'course_url', '')) else course_url end,
         access_url = case when p_data ? 'access_url' then trim(coalesce(p_data->>'access_url', '')) else access_url end,
         previous_compe_id = case when p_data ? 'previous_compe_id'
                                  then nullif(p_data->>'previous_compe_id', '')::uuid else previous_compe_id end,
         auto_status = coalesce((p_data->>'auto_status')::boolean, auto_status),
         back_restart = coalesce((p_data->'holes'->>'back_restart')::boolean, back_restart),
         show_longest = coalesce((p_data->'display'->>'longest')::boolean, show_longest),
         show_nearest = coalesce((p_data->'display'->>'nearest')::boolean, show_nearest),
         hidden_penalties = case when p_data->'display' ? 'hidden_standard'
                                 then coalesce((select array_agg(x) from jsonb_array_elements_text(
                                                  p_data->'display'->'hidden_standard') x), '{}')
                                 else hidden_penalties end,
         olympic_enabled = coalesce((p_data->'olympic'->>'enabled')::boolean, olympic_enabled),
         olympic_sand = coalesce((p_data->'olympic'->>'sand')::boolean, olympic_sand),
         olympic_kuzutetsu = coalesce((p_data->'olympic'->>'kuzutetsu')::boolean, olympic_kuzutetsu)
   where id = c.id;

  -- 組：番号で更新・追加し、リストにない組は削除（その組の参加者は「組なし」になる）
  for e in select * from jsonb_array_elements(coalesce(p_data->'groups', '[]')) loop
    v_numbers := v_numbers || (e->>'number')::int;
    insert into app.groups (compe_id, number, start_time)
    values (c.id, (e->>'number')::int, trim(coalesce(e->>'start_time', '')))
    on conflict (compe_id, number) do update set start_time = excluded.start_time;
  end loop;
  delete from app.groups where compe_id = c.id and not (number = any(v_numbers));

  -- 参加者：id があれば更新、なければ追加。リストにない人は削除
  -- 名前の重複は一意制約で検出する。入れ替え途中の重複を避けるため、先に仮の名前にする
  for e in select * from jsonb_array_elements(coalesce(p_data->'members', '[]')) loop
    if (e->>'id') is not null then
      if not exists (select 1 from app.members where id = (e->>'id')::uuid and compe_id = c.id) then
        perform app.err('invalid_input');
      end if;
      v_keep := v_keep || (e->>'id')::uuid;
    end if;
  end loop;
  delete from app.members where compe_id = c.id and not (id = any(v_keep));
  update app.members set name = left(id::text, 30) where compe_id = c.id;
  for e in select * from jsonb_array_elements(coalesce(p_data->'members', '[]')) loop
    i := i + 1;
    v_name := trim(coalesce(e->>'name', ''));
    if char_length(v_name) not between 1 and 30 then perform app.err('invalid_member_name'); end if;
    v_gid := null;
    if (e->>'group') is not null then
      select id into v_gid from app.groups where compe_id = c.id and number = (e->>'group')::int;
      if v_gid is null then perform app.err('invalid_input'); end if;
    end if;
    if (e->>'id') is not null then
      update app.members set name = v_name, group_id = v_gid, sort = i where id = (e->>'id')::uuid;
    else
      insert into app.members (compe_id, name, group_id, sort) values (c.id, v_name, v_gid, i);
    end if;
  end loop;

  -- 対象ホール
  delete from app.hole_settings where compe_id = c.id;
  foreach k in array array['english', 'longest', 'nearest'] loop
    for h in select * from jsonb_array_elements(coalesce(p_data->'holes'->k, '[]')) loop
      insert into app.hole_settings (compe_id, hole, kind)
      values (c.id, (h #>> '{}')::int, k) on conflict do nothing;
    end loop;
  end loop;

  -- オリジナル罰（リストにないものは削除。記録済みの回数も消える）
  i := 0; v_keep := '{}';
  for e in select * from jsonb_array_elements(coalesce(p_data->'custom_penalties', '[]')) loop
    i := i + 1;
    if char_length(trim(coalesce(e->>'name', ''))) not between 1 and 30 then perform app.err('invalid_input'); end if;
    if (e->>'id') is not null
       and exists (select 1 from app.penalty_types where id = (e->>'id')::uuid and compe_id = c.id) then
      update app.penalty_types set name = trim(e->>'name'), sort = 100 + i,
                                   hidden = coalesce((e->>'hidden')::boolean, false)
       where id = (e->>'id')::uuid;
      v_keep := v_keep || (e->>'id')::uuid;
    else
      insert into app.penalty_types (compe_id, name, sort, hidden)
      values (c.id, trim(e->>'name'), 100 + i, coalesce((e->>'hidden')::boolean, false))
      returning id into v_id;
      v_keep := v_keep || v_id;
    end if;
  end loop;
  delete from app.penalty_types where compe_id = c.id and not (id = any(v_keep));

  perform app.bump(c.id);
exception
  when unique_violation then
    -- 名前の重複か組番号の重複
    if sqlerrm like '%members%' then perform app.err('duplicate_member_name'); end if;
    perform app.err('invalid_input');
  when foreign_key_violation then perform app.err('invalid_input');
  when invalid_text_representation then perform app.err('invalid_input');
  when check_violation then perform app.err('invalid_input');
end $$;

-- 参加方法（共通パスワードを使う／パスワードなし）。パスワードを変えると入力ミスの記録とロックも解除する
create or replace function public.api_set_join(p_id uuid, p_mode text, p_password text) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; v_pw text := trim(coalesce(p_password, ''));
begin
  c := app.own_compe(p_id);
  if p_mode not in ('password', 'none') then perform app.err('invalid_input'); end if;
  if p_mode = 'password' and char_length(v_pw) not between 4 and 20 then perform app.err('invalid_join_password'); end if;
  update app.competitions
     set join_mode = p_mode,
         join_password = case when p_mode = 'password' then v_pw else join_password end
   where id = c.id;
  if p_mode = 'none' or v_pw is distinct from c.join_password then
    delete from app.join_attempts where compe_id = c.id;
  end if;
end $$;

-- 招待URLの再発行（古いURLと、そのURLで入った参加者のログインを無効にする）
create or replace function public.api_regenerate_invite(p_id uuid) returns text
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; v_token text := app.new_token(18);
begin
  c := app.own_compe(p_id);
  update app.competitions set invite_token = v_token, invite_version = invite_version + 1 where id = c.id;
  delete from app.member_sessions where compe_id = c.id;
  return v_token;
end $$;

create or replace function public.api_logs(p_compe_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_compe_id);
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.at desc, x.id desc) from (
      select l.id, l.at, l.actor_name as actor, l.target_name as target, l.hole, l.item, l.before_val, l.after_val,
             c.back_restart and l.hole >= 10 as back_restart
        from app.audit_logs l
       where l.compe_id = c.id
       order by l.at desc, l.id desc
       limit 2000) x
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 参加者の参加（招待URL）
-- ---------------------------------------------------------------------
create or replace function app.compe_by_invite(p_invite text) returns app.competitions
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  select * into c from app.competitions where invite_token = coalesce(p_invite, '');
  if not found then perform app.err('invite_not_found'); end if;
  if app.today_jst() > app.member_last_day(c) then perform app.err('invite_expired'); end if;
  return c;
end $$;

-- パスワードの確認（失敗回数を数えるので、結果は例外ではなく値で返す）
--   戻り値：'ok' | 'wrong' | 'locked' | 'blocked'
create or replace function app.check_join_password(c app.competitions, p_password text) returns text
language plpgsql security definer set search_path = app, public, extensions as $$
declare j app.join_attempts;
begin
  if c.join_mode = 'none' then return 'ok'; end if;
  insert into app.join_attempts (compe_id) values (c.id) on conflict (compe_id) do nothing;
  select * into j from app.join_attempts where compe_id = c.id for update;
  if j.blocked then return 'blocked'; end if;
  if j.locked_until is not null and j.locked_until > now() then return 'locked'; end if;
  if trim(coalesce(p_password, '')) = c.join_password then
    update app.join_attempts set consecutive = 0, locked_until = null where compe_id = c.id;
    return 'ok';
  end if;
  j.consecutive := j.consecutive + 1;
  j.total := j.total + 1;
  update app.join_attempts
     set consecutive = case when j.consecutive >= 10 then 0 else j.consecutive end,
         total = j.total,
         locked_until = case when j.consecutive >= 10 then now() + interval '15 minutes' else locked_until end,
         blocked = j.total >= 50
   where compe_id = c.id;
  if j.total >= 50 then return 'blocked'; end if;
  if j.consecutive >= 10 then return 'locked'; end if;
  return 'wrong';
end $$;

-- 招待URLを開いたとき：コンペの基本情報。パスワードなしのコンペなら参加者一覧も返す
create or replace function public.api_join_info(p_invite text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.compe_by_invite(p_invite);
  return jsonb_build_object(
    'compe', jsonb_build_object('id', c.id, 'name', c.name, 'event_date', c.event_date, 'course', c.course),
    'join_mode', c.join_mode,
    'members', case when c.join_mode = 'none' then app.join_member_list(c) end);
end $$;

create or replace function app.join_member_list(c app.competitions) returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
                                               'group', (select g.number from app.groups g where g.id = m.group_id))
                            order by m.sort, m.name), '[]'::jsonb)
    from app.members m where m.compe_id = c.id
$$;

-- パスワードを確認して参加者一覧を返す
create or replace function public.api_join_members(p_invite text, p_password text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; r text;
begin
  c := app.compe_by_invite(p_invite);
  r := app.check_join_password(c, p_password);
  if r <> 'ok' then return jsonb_build_object('ok', false, 'error', r); end if;
  return jsonb_build_object('ok', true, 'members', app.join_member_list(c));
end $$;

-- 名前を選んで参加する。参加トークンを返す
create or replace function public.api_join(p_invite text, p_password text, p_member_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; r text; v_token text; m app.members;
begin
  c := app.compe_by_invite(p_invite);
  r := app.check_join_password(c, p_password);
  if r <> 'ok' then return jsonb_build_object('ok', false, 'error', r); end if;
  select * into m from app.members where id = p_member_id and compe_id = c.id;
  if not found then return jsonb_build_object('ok', false, 'error', 'member_not_found'); end if;
  v_token := app.new_token(32);
  insert into app.member_sessions (token_hash, compe_id, member_id, invite_version)
  values (app.hash_token(v_token), c.id, m.id, c.invite_version);
  return jsonb_build_object('ok', true, 'token', v_token, 'compe_id', c.id,
                            'member', jsonb_build_object('id', m.id, 'name', m.name));
end $$;

create or replace function public.api_member_logout(p_token text) returns void
language sql security definer set search_path = app, public, extensions as $$
  delete from app.member_sessions where token_hash = app.hash_token(p_token)
$$;

-- ---------------------------------------------------------------------
-- 入力画面（主催者は p_token なし、参加者は参加トークンを渡す）
-- ---------------------------------------------------------------------
create or replace function public.api_competition_state(p_id uuid, p_token text default null) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; a app.actor;
begin
  c := app.get_compe(p_id);
  a := app.resolve_actor(c, p_token);
  return app.compe_body(c) || jsonb_build_object(
    'overview', app.overview_json(c),
    'compe', jsonb_build_object(
      'id', c.id, 'name', c.name, 'event_date', c.event_date, 'course', c.course,
      'status', c.status, 'local_rules', c.local_rules, 'version', c.version,
      'is_owner', a.kind = 'owner', 'public_token', c.public_token),
    'me', jsonb_build_object('kind', a.kind, 'member_id', a.member_id, 'name', a.name),
    'my_group_id', (select m.group_id from app.members m where m.id = a.member_id));
end $$;

create or replace function public.api_version(p_id uuid, p_token text default null) returns bigint
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.get_compe(p_id);
  perform app.resolve_actor(c, p_token);
  return c.version;
end $$;

create or replace function public.api_add_penalty(p_compe_id uuid, p_member_id uuid, p_hole int, p_type_id uuid,
                                                  p_delta int, p_token text default null) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; a app.actor; t app.penalty_types; v_before int; v_after int; v_ver bigint; v_target text;
begin
  c := app.get_compe(p_compe_id);
  a := app.resolve_actor(c, p_token);
  if c.status = 'finished' then perform app.err('compe_finished'); end if;
  if p_delta not in (-1, 1) or p_hole not between 1 and 18 then perform app.err('invalid_input'); end if;
  select name into v_target from app.members where compe_id = c.id and id = p_member_id;
  if v_target is null then perform app.err('invalid_input'); end if;
  select * into t from app.penalty_types where id = p_type_id and (compe_id is null or compe_id = c.id);
  if not found then perform app.err('invalid_input'); end if;
  if t.english_only and not exists (select 1 from app.hole_settings
                                     where compe_id = c.id and hole = p_hole and kind = 'english') then
    perform app.err('not_english_hole');
  end if;

  select count into v_before from app.penalty_counts
   where compe_id = c.id and member_id = p_member_id and hole = p_hole and penalty_type_id = t.id
   for update;
  v_before := coalesce(v_before, 0);
  v_after := greatest(0, v_before + p_delta);
  if v_after = v_before then
    return jsonb_build_object('count', v_after, 'version', c.version);
  end if;

  insert into app.penalty_counts (compe_id, member_id, hole, penalty_type_id, count, updated_by, updated_at)
  values (c.id, p_member_id, p_hole, t.id, v_after, a.name, now())
  on conflict (compe_id, member_id, hole, penalty_type_id)
  do update set count = greatest(0, app.penalty_counts.count + p_delta), updated_by = a.name, updated_at = now()
  returning count into v_after;

  insert into app.audit_logs (compe_id, actor_name, target_name, hole, item, before_val, after_val)
  values (c.id, a.name, v_target, p_hole, t.name, v_before::text, v_after::text);
  v_ver := app.bump(c.id);
  return jsonb_build_object('count', v_after, 'version', v_ver);
end $$;

create or replace function public.api_set_leader(p_compe_id uuid, p_hole int, p_kind text, p_member_id uuid,
                                                 p_token text default null) returns bigint
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; a app.actor; v_before uuid; v_ver bigint;
begin
  c := app.get_compe(p_compe_id);
  a := app.resolve_actor(c, p_token);
  if c.status = 'finished' then perform app.err('compe_finished'); end if;
  if p_kind not in ('longest', 'nearest') or not exists (
       select 1 from app.hole_settings where compe_id = c.id and hole = p_hole and kind = p_kind) then
    perform app.err('invalid_input');
  end if;
  if p_member_id is not null and not exists (
       select 1 from app.members where compe_id = c.id and id = p_member_id) then
    perform app.err('invalid_input');
  end if;

  select member_id into v_before from app.contest_leaders
   where compe_id = c.id and hole = p_hole and kind = p_kind for update;
  if v_before is not distinct from p_member_id then return c.version; end if;

  insert into app.contest_leaders (compe_id, hole, kind, member_id, updated_by, updated_at)
  values (c.id, p_hole, p_kind, p_member_id, a.name, now())
  on conflict (compe_id, hole, kind)
  do update set member_id = excluded.member_id, updated_by = a.name, updated_at = now();

  insert into app.audit_logs (compe_id, actor_name, target_name, hole, item, before_val, after_val)
  values (c.id, a.name, (select name from app.members where id = p_member_id), p_hole,
          case p_kind when 'longest' then 'ドラコン' else 'ニアピン' end,
          coalesce((select name from app.members where id = v_before), 'なし'),
          coalesce((select name from app.members where id = p_member_id), 'なし'));
  v_ver := app.bump(c.id);
  return v_ver;
end $$;

-- オリンピック ---------------------------------------------------------
create or replace function app.oly_text(p_state text, p_rank int, p_made boolean, p_sand boolean) returns text
language sql immutable as $$
  select case
    when p_state is null then '未入力'
    when p_state = 'giveup' then 'ギブアップ'
    when p_state = 'diamond' then 'ダイヤ' || case when p_sand then '・砂イチ' else '' end
    else (array['金', '銀', '銅', '鉄'])[p_rank]
         || case when p_made then '・成功' else '・失敗' end
         || case when p_sand then '・砂イチ' else '' end
  end
$$;

create or replace function public.api_set_group_olympic(p_compe_id uuid, p_group_id uuid, p_on boolean,
                                                        p_token text default null) returns bigint
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; a app.actor; g app.groups;
begin
  c := app.get_compe(p_compe_id);
  a := app.resolve_actor(c, p_token);
  if c.status = 'finished' then perform app.err('compe_finished'); end if;
  select * into g from app.groups where id = p_group_id and compe_id = c.id;
  if not found or p_on is null then perform app.err('invalid_input'); end if;
  if g.olympic_on = p_on then return c.version; end if;
  update app.groups set olympic_on = p_on where id = g.id;
  insert into app.audit_logs (compe_id, actor_name, item, before_val, after_val)
  values (c.id, a.name, format('オリンピック表示（%s組）', g.number),
          case when g.olympic_on then '表示' else '非表示' end,
          case when p_on then '表示' else '非表示' end);
  return app.bump(c.id);
end $$;

-- 1 ホール分（1 組）のオリンピックの結果をまとめて保存する
-- p_entries = [{member_id, state: 'none'|'diamond'|'ranked'|'giveup', rank, made, sand}]（組の全員分）
create or replace function public.api_save_olympic(p_compe_id uuid, p_hole int, p_group_id uuid, p_entries jsonb,
                                                   p_token text default null) returns bigint
language plpgsql security definer set search_path = app, public, extensions as $$
declare
  c app.competitions; a app.actor; g app.groups; e jsonb; v_members uuid[]; v_n int;
  v_member uuid; v_state text; v_rank int; v_made boolean; v_sand boolean; v_ranks int[] := '{}';
  o app.olympic_results; v_changed boolean := false; v_before text; v_after text;
begin
  c := app.get_compe(p_compe_id);
  a := app.resolve_actor(c, p_token);
  if c.status = 'finished' then perform app.err('compe_finished'); end if;
  if p_hole not between 1 and 18 then perform app.err('invalid_input'); end if;
  select * into g from app.groups where id = p_group_id and compe_id = c.id;
  if not found then perform app.err('invalid_input'); end if;
  if not c.olympic_enabled or not g.olympic_on then perform app.err('olympic_off'); end if;
  select array_agg(id) into v_members from app.members where compe_id = c.id and group_id = g.id;
  v_n := coalesce(array_length(v_members, 1), 0);
  if v_n not between 3 and 4 then perform app.err('olympic_group_size'); end if;
  if jsonb_typeof(p_entries) <> 'array' then perform app.err('invalid_input'); end if;

  for e in select * from jsonb_array_elements(p_entries) loop
    v_member := (e->>'member_id')::uuid;
    v_state := coalesce(e->>'state', 'none');
    if not (v_member = any(v_members)) or v_state not in ('none', 'diamond', 'ranked', 'giveup') then
      perform app.err('invalid_input');
    end if;
    if v_state = 'ranked' then v_ranks := v_ranks || (e->>'rank')::int; end if;
    if coalesce((e->>'sand')::boolean, false) and not (v_state = 'diamond'
         or (v_state = 'ranked' and coalesce((e->>'made')::boolean, false))) then
      perform app.err('invalid_input');
    end if;
  end loop;
  if (select count(distinct x->>'member_id') from jsonb_array_elements(p_entries) x) <> jsonb_array_length(p_entries) then
    perform app.err('invalid_input');
  end if;
  if coalesce(array_length(v_ranks, 1), 0) > 0 and
     (select array_agg(r order by r) from unnest(v_ranks) r)
       <> (select array_agg(i) from generate_series(1, array_length(v_ranks, 1)) i) then
    perform app.err('invalid_input');
  end if;

  for e in select * from jsonb_array_elements(p_entries) loop
    v_member := (e->>'member_id')::uuid;
    v_state := coalesce(e->>'state', 'none');
    v_rank := case when v_state = 'ranked' then (e->>'rank')::int end;
    v_made := case v_state when 'diamond' then true when 'ranked' then coalesce((e->>'made')::boolean, false)
                           else false end;
    v_sand := v_state in ('diamond', 'ranked') and coalesce((e->>'sand')::boolean, false);
    select * into o from app.olympic_results where compe_id = c.id and hole = p_hole and member_id = v_member for update;
    v_before := app.oly_text(o.state, o.rank, o.made, o.sand);
    v_after := app.oly_text(case when v_state = 'none' then null else v_state end, v_rank, v_made, v_sand);
    if v_before = v_after then continue; end if;
    if v_state = 'none' then
      delete from app.olympic_results where compe_id = c.id and hole = p_hole and member_id = v_member;
    else
      insert into app.olympic_results (compe_id, hole, member_id, state, rank, made, sand, updated_by, updated_at)
      values (c.id, p_hole, v_member, v_state, v_rank, v_made, v_sand, a.name, now())
      on conflict (compe_id, hole, member_id) do update
        set state = excluded.state, rank = excluded.rank, made = excluded.made, sand = excluded.sand,
            updated_by = a.name, updated_at = now();
    end if;
    insert into app.audit_logs (compe_id, actor_name, target_name, hole, item, before_val, after_val)
    values (c.id, a.name, (select name from app.members where id = v_member), p_hole, 'オリンピック', v_before, v_after);
    v_changed := true;
  end loop;

  if v_changed then return app.bump(c.id); end if;
  return c.version;
exception
  when invalid_text_representation then perform app.err('invalid_input');
  when check_violation then perform app.err('invalid_input');
end $$;

-- ---------------------------------------------------------------------
-- 公開ダッシュボード（ログイン不要。開催日の 30 日後まで）
-- コンペIDも返す（ダッシュボードから入力画面へ直接移るため。F-28a）。招待トークンは返さない
-- ---------------------------------------------------------------------
create or replace function public.api_dashboard(p_public_token text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  select * into c from app.competitions where public_token = coalesce(p_public_token, '');
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if app.today_jst() > c.event_date + 30 then return jsonb_build_object('error', 'expired'); end if;
  return app.compe_body(c) || jsonb_build_object(
    'overview', app.overview_json(c),
    'compe', jsonb_build_object(
      'id', c.id, 'name', c.name, 'event_date', c.event_date, 'course', c.course, 'status', c.status,
      'local_rules', c.local_rules, 'version', c.version));
end $$;

create or replace function public.api_dashboard_version(p_public_token text) returns bigint
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  select * into c from app.competitions where public_token = coalesce(p_public_token, '');
  if not found or app.today_jst() > c.event_date + 30 then return -1; end if;
  return c.version;
end $$;

-- ---------------------------------------------------------------------
-- 全体管理者
-- ---------------------------------------------------------------------
create or replace function public.api_admin_overview() returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare s app.settings := app.cfg();
begin
  perform app.require_admin();
  return jsonb_build_object(
    'recruiting', s.recruiting, 'recruiting_open', app.recruiting_open(),
    'contact_enabled', s.contact_enabled, 'contact_url', s.contact_url,
    'organizers', (select count(*) from app.organizers), 'max_organizers', s.max_organizers,
    'compes_this_month', (select count(*) from app.competitions
                           where date_trunc('month', created_at at time zone 'Asia/Tokyo')
                               = date_trunc('month', now() at time zone 'Asia/Tokyo')),
    'compes_active', (select count(*) from app.competitions where status = 'active'),
    'compes_total', (select count(*) from app.competitions),
    'db_size_bytes', pg_database_size(current_database()));
end $$;

create or replace function public.api_admin_organizers() returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
begin
  perform app.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', o.id, 'display_name', o.display_name, 'email', o.email, 'status', o.status,
             'created_at', o.created_at, 'last_login_at', o.last_login_at,
             'compes', (select count(*) from app.competitions c where c.owner_id = o.id))
           order by o.created_at desc)
      from app.organizers o), '[]'::jsonb);
end $$;

create or replace function public.api_admin_set_organizer_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
begin
  perform app.require_admin();
  if p_status not in ('active', 'suspended') then perform app.err('invalid_input'); end if;
  if p_id = auth.uid() then perform app.err('forbidden'); end if;   -- 自分自身は停止できない
  update app.organizers set status = p_status where id = p_id;
  if not found then perform app.err('not_found'); end if;
end $$;

create or replace function public.api_admin_update_settings(p_recruiting boolean, p_contact_enabled boolean,
                                                            p_contact_url text) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare v_url text := trim(coalesce(p_contact_url, ''));
begin
  perform app.require_admin();
  if p_recruiting is null or p_contact_enabled is null then perform app.err('invalid_input'); end if;
  if v_url <> '' and v_url !~ '^https://(docs\.google\.com/forms/|forms\.gle/)' then
    perform app.err('invalid_contact_url');
  end if;
  if p_contact_enabled and v_url = '' then perform app.err('invalid_contact_url'); end if;
  update app.settings set recruiting = p_recruiting, contact_enabled = p_contact_enabled, contact_url = v_url
   where id;
end $$;

-- ---------------------------------------------------------------------
-- 準備チェックリスト（4.10）。主催者本人だけが使える（参加トークンでは読めない）
-- 操作ログには残さず、ダッシュボードの版番号（version）も上げない
-- ---------------------------------------------------------------------

-- 基本設定を読む
create or replace function public.api_checklist_template() returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers;
begin
  o := app.require_organizer();
  return jsonb_build_object('items', app.checklist_template_of(o.id), 'saved', o.checklist_saved,
                            'defaults', app.default_checklist(), 'max', (app.cfg()).max_checklist_items);
end $$;

-- 基本設定を保存する（並び順のとおり全件置き換え）。p_items = [{name, memo, offset_days|null}]
create or replace function public.api_save_checklist_template(p_items jsonb) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers; e jsonb; i int := 0;
begin
  o := app.require_organizer();
  if jsonb_typeof(coalesce(p_items, 'null')) <> 'array' then perform app.err('invalid_input'); end if;
  if jsonb_array_length(p_items) > (app.cfg()).max_checklist_items then perform app.err('limit_checklist'); end if;
  delete from app.checklist_templates where organizer_id = o.id;
  for e in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    perform app.check_checklist_text(e->>'name', e->>'memo');
    if jsonb_typeof(e->'offset_days') not in ('number', 'null') and e ? 'offset_days' then
      perform app.err('invalid_input');
    end if;
    if (e->>'offset_days')::int not between -365 and 365 then perform app.err('invalid_input'); end if;
    insert into app.checklist_templates (organizer_id, sort, name, memo, offset_days)
    values (o.id, i, trim(e->>'name'), coalesce(e->>'memo', ''), (e->>'offset_days')::int);
  end loop;
  update app.organizers set checklist_saved = true where id = o.id;
end $$;

-- 基本設定を既定の9項目に戻す
create or replace function public.api_reset_checklist_template() returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers;
begin
  o := app.require_organizer();
  delete from app.checklist_templates where organizer_id = o.id;
  update app.organizers set checklist_saved = false where id = o.id;
end $$;

-- コンペでチェックリストを使う・使わない（使わないにしても消さずに隠す）
create or replace function public.api_set_checklist_enabled(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  update app.competitions set checklist_enabled = coalesce(p_on, false) where id = c.id returning * into c;
  if c.checklist_enabled then perform app.ensure_checklist(c); end if;
end $$;

create or replace function app.checklist_json(c app.competitions) returns jsonb
language sql stable security definer set search_path = app, public, extensions as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'event_date', c.event_date, 'status', c.status,
    'enabled', c.checklist_enabled, 'today', app.today_jst(), 'max', (app.cfg()).max_checklist_items,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'name', i.name, 'memo', i.memo, 'due_mode', i.due_mode,
               'offset_days', i.offset_days, 'due_date', i.due_date, 'due', app.checklist_due(c, i),
               'checked_at', i.checked_at) order by i.sort)
        from app.checklist_items i where i.compe_id = c.id), '[]'::jsonb))
$$;

-- コンペのチェックリストを読む（使っていないときは enabled=false と、作ってあれば項目を返す）
create or replace function public.api_checklist(p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  return app.checklist_json(c);
end $$;

-- チェックの付け外し（付けた日時を記録、外すと消す）
create or replace function public.api_check_checklist_item(p_id uuid, p_item_id uuid, p_checked boolean)
returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  update app.checklist_items
     set checked_at = case when coalesce(p_checked, false) then coalesce(checked_at, now()) end
   where id = p_item_id and compe_id = c.id;
  if not found then perform app.err('not_found'); end if;
  return app.checklist_json(c);
end $$;

-- コンペのチェックリストを保存（並び順のとおり。リストにない項目は削除）
-- p_items = [{id?, name, memo, due_mode, offset_days?, due_date?, checked}]
create or replace function public.api_save_checklist(p_id uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; e jsonb; i int := 0; v_id uuid; v_keep uuid[] := '{}';
        v_mode text; v_off int; v_date date; v_checked boolean;
begin
  c := app.own_compe(p_id);
  if jsonb_typeof(coalesce(p_items, 'null')) <> 'array' then perform app.err('invalid_input'); end if;
  if jsonb_array_length(p_items) > (app.cfg()).max_checklist_items then perform app.err('limit_checklist'); end if;
  for e in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    perform app.check_checklist_text(e->>'name', e->>'memo');
    v_mode := coalesce(e->>'due_mode', 'none');
    if v_mode not in ('offset', 'date', 'none') then perform app.err('invalid_input'); end if;
    v_off := case when v_mode = 'offset' then (e->>'offset_days')::int end;
    v_date := case when v_mode = 'date' then (e->>'due_date')::date end;
    if (v_mode = 'offset' and (v_off is null or v_off not between -365 and 365))
       or (v_mode = 'date' and v_date is null) then
      perform app.err('invalid_input');
    end if;
    v_checked := coalesce((e->>'checked')::boolean, false);
    v_id := null;
    if e ? 'id' and e->>'id' is not null then
      update app.checklist_items
         set sort = i, name = trim(e->>'name'), memo = coalesce(e->>'memo', ''), due_mode = v_mode,
             offset_days = v_off, due_date = v_date,
             checked_at = case when v_checked then coalesce(checked_at, now()) end
       where id = (e->>'id')::uuid and compe_id = c.id
      returning id into v_id;
    end if;
    if v_id is null then
      insert into app.checklist_items (compe_id, sort, name, memo, due_mode, offset_days, due_date, checked_at)
      values (c.id, i, trim(e->>'name'), coalesce(e->>'memo', ''), v_mode, v_off, v_date,
              case when v_checked then now() end)
      returning id into v_id;
    end if;
    v_keep := v_keep || v_id;
  end loop;
  delete from app.checklist_items where compe_id = c.id and not (id = any(v_keep));
  update app.competitions set checklist_created = true where id = c.id;
  return app.checklist_json(c);
end $$;

-- ---------------------------------------------------------------------
-- スコアと表彰式（4.11）。ラウンド中のスコアは扱わず、ラウンド後の前半・後半の合計だけを主催者が入力する
-- 固定ハンデは参加者・ダッシュボードにも見せる。結果は主催者が公開したあとだけ見せる
-- ---------------------------------------------------------------------

-- ハンデの検査（小数1桁、-10〜54。null は未設定）
create or replace function app.check_handicap(v jsonb) returns numeric
language plpgsql immutable as $$
declare n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'number' then perform app.err('invalid_handicap'); end if;
  n := (v #>> '{}')::numeric;
  if n not between -10 and 54 or n <> round(n, 1) then perform app.err('invalid_handicap'); end if;
  return n;
end $$;

-- 名簿を読む
create or replace function public.api_roster() returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers;
begin
  o := app.require_organizer();
  return jsonb_build_object('max', (app.cfg()).max_roster, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('name', r.name, 'handicap', r.handicap) order by r.sort)
      from app.roster r where r.organizer_id = o.id), '[]'::jsonb));
end $$;

-- 名簿を保存（並び順のとおり全件置き換え）。p_items = [{name, handicap}]
create or replace function public.api_save_roster(p_items jsonb) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare o app.organizers; e jsonb; i int := 0; v_name text;
begin
  o := app.require_organizer();
  if jsonb_typeof(coalesce(p_items, 'null')) <> 'array' then perform app.err('invalid_input'); end if;
  if jsonb_array_length(p_items) > (app.cfg()).max_roster then perform app.err('limit_roster'); end if;
  delete from app.roster where organizer_id = o.id;
  for e in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    v_name := trim(coalesce(e->>'name', ''));
    if char_length(v_name) not between 1 and 30 then perform app.err('invalid_member_name'); end if;
    if exists (select 1 from app.roster where organizer_id = o.id and name = v_name) then
      perform app.err('duplicate_member_name');
    end if;
    insert into app.roster (organizer_id, sort, name, handicap)
    values (o.id, i, v_name, app.check_handicap(e->'handicap'));
  end loop;
end $$;

-- コンペでスコアと表彰式を使う・使わない（使わないにしても入力済みの値は消さない）
create or replace function public.api_set_scoring(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  update app.competitions set scoring_enabled = coalesce(p_on, false) where id = c.id;
  perform app.bump(c.id);
end $$;

-- ハンデ（と参加者の名前）を名簿または自分の別のコンペからコピーする。p_source = 'roster' またはコンペのID
-- 同じ名前の参加者がいればハンデを上書きし、いなければ参加者として追加する
create or replace function public.api_copy_handicaps(p_id uuid, p_source text) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; src app.competitions; v_added int := 0; v_updated int := 0; v_sort int; e record;
begin
  c := app.own_compe(p_id);
  create temp table if not exists tmp_hc (name text, handicap numeric, sort int) on commit drop;
  delete from tmp_hc where true; -- 本番（Supabase）は WHERE のない DELETE を拒否する（pg-safeupdate）
  if p_source = 'roster' then
    insert into tmp_hc select r.name, r.handicap, r.sort from app.roster r where r.organizer_id = c.owner_id;
  else
    begin
      src := app.own_compe(p_source::uuid);
    exception when invalid_text_representation then perform app.err('invalid_input');
    end;
    if src.id = c.id then perform app.err('invalid_input'); end if;
    insert into tmp_hc select m.name, m.handicap, m.sort from app.members m where m.compe_id = src.id;
  end if;
  if (select count(*) from app.members m where m.compe_id = c.id)
     + (select count(*) from tmp_hc t where not exists (
          select 1 from app.members m where m.compe_id = c.id and m.name = t.name)) > (app.cfg()).max_members then
    perform app.err('limit_members');
  end if;
  select coalesce(max(sort), 0) into v_sort from app.members where compe_id = c.id;
  for e in select * from tmp_hc order by sort loop
    update app.members set handicap = e.handicap where compe_id = c.id and name = e.name;
    if found then
      v_updated := v_updated + 1;
    else
      v_sort := v_sort + 1;
      insert into app.members (compe_id, name, sort, handicap) values (c.id, e.name, v_sort, e.handicap);
      v_added := v_added + 1;
    end if;
  end loop;
  perform app.bump(c.id);
  return jsonb_build_object('added', v_added, 'updated', v_updated);
end $$;

-- 主催者の入力画面用：参加者ごとのハンデと結果
create or replace function public.api_scores(p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  return jsonb_build_object(
    'id', c.id, 'name', c.name, 'event_date', c.event_date, 'enabled', c.scoring_enabled,
    'published', c.results_published, 'tobi', to_jsonb(c.tobi_ranks),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', m.id, 'name', m.name, 'group', g.number,
                                          'handicap', m.handicap, 'front', m.score_front, 'back', m.score_back,
                                          'withdrawn', m.withdrawn)
                       order by g.number nulls last, m.sort, m.name)
        from app.members m left join app.groups g on g.id = m.group_id where m.compe_id = c.id), '[]'::jsonb));
end $$;

-- ハンデと結果を保存。p_rows = [{member_id, handicap, front, back, withdrawn}]、p_tobi = 飛び賞の順位（[5, 10] の形）
drop function if exists public.api_save_scores(uuid, jsonb, int[]);
-- p_remove：結果の画面から削除する参加者の id（コンペ設定で参加者を消すのと同じ。その人の記録も消える）
drop function if exists public.api_save_scores(uuid, jsonb, jsonb);
create or replace function public.api_save_scores(p_id uuid, p_rows jsonb, p_tobi jsonb default null,
                                                  p_remove jsonb default null) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; e jsonb; v_front int; v_back int; v_tobi int[]; v_remove uuid[];
begin
  c := app.own_compe(p_id);
  if jsonb_typeof(coalesce(p_rows, 'null')) <> 'array' then perform app.err('invalid_input'); end if;
  if p_remove is not null and jsonb_typeof(p_remove) <> 'null' then
    if jsonb_typeof(p_remove) <> 'array' or exists (select 1 from jsonb_array_elements(p_remove) x where jsonb_typeof(x) <> 'string') then
      perform app.err('invalid_input');
    end if;
    begin
      select coalesce(array_agg((x #>> '{}')::uuid), '{}') into v_remove from jsonb_array_elements(p_remove) x;
    exception when invalid_text_representation then perform app.err('invalid_input');
    end;
    if exists (select 1 from unnest(v_remove) r where not exists (
         select 1 from app.members m where m.id = r and m.compe_id = c.id)) then
      perform app.err('invalid_input');
    end if;
    delete from app.members where compe_id = c.id and id = any(v_remove);
  end if;
  for e in select * from jsonb_array_elements(p_rows) loop
    v_front := (e->>'front')::int;
    v_back := (e->>'back')::int;
    if v_front not between 1 and 99 or v_back not between 1 and 99 then perform app.err('invalid_score'); end if;
    update app.members
       set handicap = app.check_handicap(e->'handicap'), score_front = v_front, score_back = v_back,
           withdrawn = coalesce((e->>'withdrawn')::boolean, false)
     where id = (e->>'member_id')::uuid and compe_id = c.id;
    if not found then perform app.err('invalid_input'); end if;
  end loop;
  if p_tobi is not null and jsonb_typeof(p_tobi) <> 'null' then
    if jsonb_typeof(p_tobi) <> 'array' or jsonb_array_length(p_tobi) > 20
       or exists (select 1 from jsonb_array_elements(p_tobi) x where jsonb_typeof(x) <> 'number') then
      perform app.err('invalid_input');
    end if;
    select coalesce(array_agg(distinct (x #>> '{}')::int order by (x #>> '{}')::int), '{}') into v_tobi
      from jsonb_array_elements(p_tobi) x;
    if exists (select 1 from unnest(v_tobi) x where x not between 2 and 100) then perform app.err('invalid_input'); end if;
    update app.competitions set tobi_ranks = v_tobi where id = c.id;
  end if;
  perform app.bump(c.id);
end $$;

-- 結果を公開する・やめる
create or replace function public.api_publish_results(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  if not c.scoring_enabled then perform app.err('invalid_input'); end if;
  update app.competitions set results_published = coalesce(p_on, false) where id = c.id;
  perform app.bump(c.id);
end $$;

-- コンペのハンデを名簿に反映（同じ名前は上書き、いなければ追加。ハンデ未設定の人は対象外）
create or replace function public.api_roster_from_compe(p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions; v_added int := 0; v_updated int := 0; v_sort int; m record;
begin
  c := app.own_compe(p_id);
  if (select count(*) from app.roster r where r.organizer_id = c.owner_id)
     + (select count(*) from app.members x where x.compe_id = c.id and x.handicap is not null
          and not exists (select 1 from app.roster r where r.organizer_id = c.owner_id and r.name = x.name))
     > (app.cfg()).max_roster then
    perform app.err('limit_roster');
  end if;
  select coalesce(max(sort), 0) into v_sort from app.roster where organizer_id = c.owner_id;
  for m in select x.name, x.handicap from app.members x
            where x.compe_id = c.id and x.handicap is not null order by x.sort, x.name loop
    update app.roster set handicap = m.handicap where organizer_id = c.owner_id and name = m.name;
    if found then
      v_updated := v_updated + 1;
    else
      v_sort := v_sort + 1;
      insert into app.roster (organizer_id, sort, name, handicap) values (c.owner_id, v_sort, m.name, m.handicap);
      v_added := v_added + 1;
    end if;
  end loop;
  return jsonb_build_object('added', v_added, 'updated', v_updated);
end $$;

-- ---------------------------------------------------------------------
-- コンペのホーム（主催者）。進み具合と、招待URL・ダッシュボードURL
-- ---------------------------------------------------------------------
create or replace function public.api_compe_home(p_id uuid) returns jsonb
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  return app.compe_summary(c) || jsonb_build_object(
    'invite_token', c.invite_token, 'public_token', c.public_token, 'join_mode', c.join_mode,
    'join_password', c.join_password, 'today', app.today_jst(),
    'checklist_enabled', c.checklist_enabled, 'scoring_enabled', c.scoring_enabled);
end $$;

-- 招待URL・案内文をコピーしたことを記録（「次にやること」の表示用。最初の1回だけ）
create or replace function public.api_mark_invite_shared(p_id uuid) returns void
language plpgsql security definer set search_path = app, public, extensions as $$
declare c app.competitions;
begin
  c := app.own_compe(p_id);
  update app.competitions set invite_shared_at = coalesce(invite_shared_at, now()) where id = c.id;
end $$;

-- ---------------------------------------------------------------------
-- 開催の自動切り替え（4.12・F-83〜F-87）
--  'start'：開催日の 4:15 に「準備中」なら「開催中」へ
--  'end'  ：開催日の 22:15 に「終了」でなければ「終了」へ
-- 定時に1回だけ動くので、そのあと主催者が手で変えた状態は上書きしない
-- ---------------------------------------------------------------------
create or replace function app.auto_status(p_phase text) returns int
language plpgsql security definer set search_path = app, public, extensions as $$
declare v_id uuid; n int := 0;
begin
  if p_phase not in ('start', 'end') then raise exception 'invalid phase'; end if;
  for v_id in
    update app.competitions
       set status = case when p_phase = 'start' then 'active' else 'finished' end
     where auto_status and event_date = app.today_jst()
       and ((p_phase = 'start' and status = 'preparing') or (p_phase = 'end' and status <> 'finished'))
    returning id
  loop
    perform app.bump(v_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 毎日の自動削除（pg_cron。日本時間の3:00＝UTC 18:00）
-- pg_cron が入っていない環境（ローカルのテストなど）では何もしない
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'competta-cleanup') then
      perform cron.unschedule('competta-cleanup');
    end if;
    perform cron.schedule('competta-cleanup', '0 18 * * *', 'select app.cleanup()');
    -- 開催の自動切り替え（日本時間 4:15＝UTC 19:15、22:15＝UTC 13:15）
    if exists (select 1 from cron.job where jobname = 'competta-auto-start') then
      perform cron.unschedule('competta-auto-start');
    end if;
    perform cron.schedule('competta-auto-start', '15 19 * * *', $j$select app.auto_status('start')$j$);
    if exists (select 1 from cron.job where jobname = 'competta-auto-end') then
      perform cron.unschedule('competta-auto-end');
    end if;
    perform cron.schedule('competta-auto-end', '15 13 * * *', $j$select app.auto_status('end')$j$);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 権限：app スキーマは誰にも見せず、api_* だけ実行可能にする
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  execute 'revoke all on schema app from public';
  for r in select format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) as sig,
                  n.nspname as ns
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where (n.nspname = 'app') or (n.nspname = 'public' and p.proname like 'api\_%')
  loop
    execute 'revoke all on function ' || r.sig || ' from public';
    if r.ns = 'public' and exists (select 1 from pg_roles where rolname = 'anon') then
      execute 'grant execute on function ' || r.sig || ' to anon, authenticated';
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema app from anon, authenticated';
    execute 'revoke all on schema app from anon, authenticated';
  end if;
end $$;
