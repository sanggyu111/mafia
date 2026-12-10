-- 아무도 없는 방을 지운다.
-- 화면이 켜진 폰은 1분마다 touch_room()으로 "아직 있어요" 신호를 보내고, 게임 행동도 신호로 친다.
-- 마지막 신호 뒤로 대기실은 3분, 게임 중은 30분(토론하느라 화면이 꺼져 있을 수 있음), 게임 끝은 10분이 지나면 끝난 방이다.

alter table public.rooms
  add column last_seen_at timestamptz not null default now();

-- 끝난 방인지. 서버 함수와 정리 작업이 같은 기준을 쓴다.
create function public.room_abandoned(p_state jsonb, p_last_seen_at timestamptz)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_last_seen_at < now() - case p_state ->> 'phase'
    when 'lobby' then interval '3 minutes'
    when 'gameOver' then interval '10 minutes'
    else interval '30 minutes'
  end;
$$;

-- 서버 함수가 rooms를 읽을 때 select("..., abandoned")로 같은 기준을 받아 가게 하는 계산 칸
create function public.abandoned(p_room public.rooms)
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.room_abandoned(p_room.state, p_room.last_seen_at);
$$;

-- 방에 있는 사람이 "아직 있어요" 신호를 보낸다. 방이 없거나 그 방 사람이 아니면 false.
create function public.touch_room(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.rooms
     set last_seen_at = now()
   where code = p_code
     and exists (
       select 1 from public.player_views
        where room_code = p_code
          and player_id = (select auth.uid())
          and view is not null
     );
  return found;
end;
$$;

revoke execute on function public.touch_room(text) from public, anon;
grant execute on function public.touch_room(text) to authenticated;

-- 게임 행동으로 저장할 때도 신호로 친다
create or replace function public.save_room(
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
         updated_at = now(),
         last_seen_at = now()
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

-- 방 만들기: 같은 코드의 끝난 방은 지우고 만든다 (예전에는 12시간 기준)
create or replace function public.create_room(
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
     and public.room_abandoned(state, last_seen_at);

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

-- 끝난 방을 모두 지운다. 화면 데이터도 함께 지워져(cascade) 남아 있던 폰은 첫 화면으로 돌아간다.
create function public.delete_abandoned_rooms()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted integer;
begin
  delete from public.rooms where public.room_abandoned(state, last_seen_at);
  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

revoke execute on function public.delete_abandoned_rooms() from public, anon, authenticated;
grant execute on function public.delete_abandoned_rooms() to service_role;

-- 1분마다 끝난 방을 지우는 예약 작업
create extension if not exists pg_cron;

select cron.schedule('delete-abandoned-rooms', '* * * * *', 'select public.delete_abandoned_rooms()');
