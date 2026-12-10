create table public.game_records (
  id bigint generated always as identity primary key,
  room_code text not null,
  nicknames text[] not null,
  record jsonb not null,
  finished_at timestamptz not null default now()
);

create index game_records_nicknames_idx on public.game_records using gin (nicknames);

alter table public.game_records enable row level security;

create function public.save_game_record(p_room_code text, p_record jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  names text[] := array(
    select distinct player ->> 'name'
      from jsonb_array_elements(p_record -> 'players') as player
  );
begin
  insert into public.game_records (room_code, nicknames, record)
  values (p_room_code, names, p_record);

  delete from public.game_records as old
   where old.nicknames && names
     and not exists (
       select 1
         from unnest(old.nicknames) as name
        where (
          select count(*)
            from public.game_records as newer
           where newer.nicknames @> array[name]
             and newer.id > old.id
        ) < 5
     );
end;
$$;

revoke execute on function public.save_game_record(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_game_record(text, jsonb) to service_role;

create function public.recent_game_records(p_nickname text)
returns table (finished_at timestamptz, record jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select finished_at, record
    from public.game_records
   where nicknames @> array[btrim(p_nickname)]
   order by id desc
   limit 5;
$$;

revoke execute on function public.recent_game_records(text) from public;
grant execute on function public.recent_game_records(text) to anon, authenticated;
