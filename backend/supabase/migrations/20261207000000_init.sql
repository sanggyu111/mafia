-- 마피아 게임의 표와 접근 규칙.
-- 전체 게임 상태(직업 포함)는 rooms에만 있고 폰은 읽을 수 없다.
-- 폰은 자기 화면 데이터(player_views) 한 줄만 읽고, 그 줄이 바뀌면 Realtime으로 받는다.

-- 방 하나 = 한 줄. 서버 함수(service role)만 읽고 쓴다.
create table public.rooms (
  code text primary key check (code ~ '^[A-Z]{4}$'),
  password_hash text not null,
  state jsonb not null,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.rooms enable row level security;
-- 정책이 없으므로 anon·authenticated는 아무것도 못 한다. service role은 RLS를 건너뛴다.

-- 플레이어마다 한 줄의 화면 데이터. view가 null이면 "이 방에 더는 없음"(내보내짐·나감).
create table public.player_views (
  room_code text not null references public.rooms (code) on delete cascade,
  player_id uuid not null,
  view jsonb,
  version integer not null,
  updated_at timestamptz not null default now(),
  primary key (room_code, player_id)
);

create index player_views_player_idx on public.player_views (player_id, updated_at desc);

alter table public.player_views enable row level security;

create policy "본인 화면 데이터만 읽기"
  on public.player_views for select
  to authenticated
  using (player_id = (select auth.uid()));

-- 입장 시도 기록. 비밀번호가 맞으면 지우고, 틀리면 남겨서 너무 많이 틀리면 잠시 막는다.
create table public.join_failures (
  id bigint generated always as identity primary key,
  player_id uuid not null,
  room_code text not null,
  failed_at timestamptz not null default now()
);

create index join_failures_lookup_idx on public.join_failures (room_code, failed_at desc);
create index join_failures_age_idx on public.join_failures (failed_at);

alter table public.join_failures enable row level security;

-- Realtime이 player_views의 변경을 보내도록 등록한다.
alter publication supabase_realtime add table public.player_views;

-- 상태 저장과 모두의 화면 데이터 저장을 한 트랜잭션으로 한다.
-- 읽은 뒤에 다른 요청이 먼저 저장했으면(version이 달라졌으면) false를 돌려주고, 서버 함수가 다시 시도한다.
-- p_views: [{ "playerId": uuid, "view": PlayerView | null }, ...]
create function public.save_room(
  p_code text,
  p_expected_version integer,
  p_state jsonb,
  p_views jsonb
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.rooms
     set state = p_state,
         version = version + 1,
         updated_at = now()
   where code = p_code
     and version = p_expected_version;
  if not found then
    return false;
  end if;

  insert into public.player_views (room_code, player_id, view, version, updated_at)
  -- JSON null은 SQL null로 바꿔 저장한다 ("이 방에 더는 없음")
  select p_code, (item ->> 'playerId')::uuid, nullif(item -> 'view', 'null'::jsonb), p_expected_version + 1, now()
    from jsonb_array_elements(p_views) as item
  on conflict (room_code, player_id) do update
     set view = excluded.view,
         version = excluded.version,
         updated_at = excluded.updated_at;
  return true;
end;
$$;

revoke execute on function public.save_room(text, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_room(text, integer, jsonb, jsonb) to service_role;

-- 방을 만든다. 12시간 동안 바뀌지 않은 같은 코드의 방은 끝난 것으로 보고 지운 뒤 만든다.
-- 방과 방장의 화면 데이터를 한 번에 넣어, 그사이 다른 사람이 끼어들 수 없게 한다.
-- 같은 코드의 방이 살아 있으면 false.
create function public.create_room(
  p_code text,
  p_password_hash text,
  p_state jsonb,
  p_views jsonb
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.rooms
   where code = p_code
     and updated_at < now() - interval '12 hours';

  insert into public.rooms (code, password_hash, state, version)
  values (p_code, p_password_hash, p_state, 1)
  on conflict (code) do nothing;
  if not found then
    return false;
  end if;

  insert into public.player_views (room_code, player_id, view, version, updated_at)
  select p_code, (item ->> 'playerId')::uuid, item -> 'view', 1, now()
    from jsonb_array_elements(p_views) as item;
  return true;
end;
$$;

-- 입장 시도를 시작한다. 같은 방에 대한 시도는 한 줄로 세워(잠금) 동시에 몰아 보내도 개수를 못 속인다.
-- 이 사람이 10분 동안 5번, 또는 이 방에 누구든 10분 동안 30번 틀렸으면 null을 돌려준다.
-- 아니면 시도 기록을 남기고 그 id를 돌려준다. 비밀번호가 맞으면 서버 함수가 그 기록을 지운다.
create function public.begin_join_attempt(
  p_code text,
  p_player uuid
) returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  attempt_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('join:' || p_code));

  -- 하루 지난 기록은 정리한다
  delete from public.join_failures where failed_at < now() - interval '1 day';

  if (select count(*) from public.join_failures
       where room_code = p_code and player_id = p_player
         and failed_at > now() - interval '10 minutes') >= 5
     or (select count(*) from public.join_failures
          where room_code = p_code
            and failed_at > now() - interval '10 minutes') >= 30 then
    return null;
  end if;

  insert into public.join_failures (player_id, room_code)
  values (p_player, p_code)
  returning id into attempt_id;
  return attempt_id;
end;
$$;

revoke execute on function public.create_room(text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.create_room(text, text, jsonb, jsonb) to service_role;
revoke execute on function public.begin_join_attempt(text, uuid) from public, anon, authenticated;
grant execute on function public.begin_join_attempt(text, uuid) to service_role;
