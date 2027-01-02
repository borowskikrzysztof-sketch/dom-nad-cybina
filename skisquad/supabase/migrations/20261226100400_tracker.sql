-- ===== NAGRYWANIE PRZY ZABLOKOWANYM IPHONIE (wersja internetowa) =====
-- Osobna aplikacja (Overland) wysyła GPS w tle. Ślad czeka tu maks. 14 dni, widzi go tylko właściciel, a SkiSquad zamienia go w zjazdy i kasuje.
-- Kod urządzenia pozwala wyłącznie DOPISYWAĆ punkty. W bazie leży tylko jego skrót.
create table private.trackers (user_id uuid primary key references auth.users(id) on delete cascade, token_hash text not null unique, created_at timestamptz not null default now(), last_at timestamptz);
create table private.tracker_points (user_id uuid not null references auth.users(id) on delete cascade, t timestamptz not null, lat float8 not null, lon float8 not null, alt real, acc real not null, spd real, hdg real, primary key(user_id, t));
create or replace function public.tracker_create() returns text language plpgsql security definer set search_path = '' as $$
declare k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'Wymagane logowanie' using errcode='42501'; end if;
  insert into private.trackers(user_id, token_hash) values (auth.uid(), encode(sha256(convert_to(k,'UTF8')),'hex'))
  on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now(), last_at = null;
  return k;
end $$;
create or replace function public.tracker_delete() returns void language sql security definer set search_path = '' as $$
  delete from private.trackers where user_id = auth.uid(); delete from private.tracker_points where user_id = auth.uid(); $$;
create or replace function public.tracker_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', exists(select 1 from private.trackers where user_id = auth.uid()), 'last_at', (select last_at from private.trackers where user_id = auth.uid()),
    'waiting', (select count(*) from private.tracker_points where user_id = auth.uid())) $$;
create or replace function public.tracker_fetch(p_after timestamptz default '-infinity') returns table(t timestamptz, lat float8, lon float8, alt real, acc real, spd real, hdg real) language sql stable security definer set search_path = '' as $$
  select x.t, x.lat, x.lon, x.alt, x.acc, x.spd, x.hdg from private.tracker_points x where x.user_id = auth.uid() and x.t > p_after order by x.t limit 1000 $$;
create or replace function public.tracker_ack(p_from timestamptz, p_to timestamptz) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin delete from private.tracker_points where user_id = auth.uid() and t between p_from and p_to; get diagnostics n = row_count; return n; end $$;

-- Jeden argument bez nazwy: PostgREST przekazuje całą treść żądania, niezależnie od dodatkowych pól.
create or replace function public.tracker_ingest(json) returns json language plpgsql security definer set search_path = '' as $$
declare b jsonb := $1::jsonb; k text; u uuid; f jsonb; c jsonb; pr jsonb; ts timestamptz; la float8; lo float8;
begin
  if jsonb_typeof(b->'locations') is distinct from 'array' then raise exception 'Zły format' using errcode='22023'; end if;
  if jsonb_array_length(b->'locations') = 0 then return json_build_object('result','ok'); end if;
  if jsonb_array_length(b->'locations') > 5000 then raise exception 'Za duża paczka' using errcode='22023'; end if;
  select x.value->'properties'->>'device_id' into k from jsonb_array_elements(b->'locations') x where coalesce(x.value->'properties'->>'device_id','') <> '' limit 1;
  select user_id into u from private.trackers where token_hash = encode(sha256(convert_to(coalesce(k,''),'UTF8')),'hex');
  if u is null then raise exception 'Nieznane urządzenie' using errcode='42501'; end if;
  delete from private.tracker_points where user_id = u and t < now() - interval '14 days';
  if (select count(*) from private.tracker_points where user_id = u) > 400000 then raise exception 'Skrzynka pełna – otwórz SkiSquad'; end if;
  for f in select value from jsonb_array_elements(b->'locations') loop
    -- jeden uszkodzony punkt nie może zablokować całej kolejki w telefonie
    begin
      c := f->'geometry'->'coordinates'; pr := f->'properties'; lo := (c->>0)::float8; la := (c->>1)::float8; ts := (pr->>'timestamp')::timestamptz;
      continue when f->'geometry'->>'type' is distinct from 'Point' or la is null or lo is null or ts is null or abs(la) > 90 or abs(lo) > 180 or ts > now() + interval '5 minutes' or ts < now() - interval '14 days';
      insert into private.tracker_points values (u, ts, la, lo, (pr->>'altitude')::real, greatest(coalesce((pr->>'horizontal_accuracy')::real, 15), 0), case when (pr->>'speed')::real >= 0 then (pr->>'speed')::real end, case when (pr->>'course')::real >= 0 then (pr->>'course')::real end) on conflict do nothing;
    exception when data_exception or not_null_violation then null; end;
  end loop;
  update private.trackers set last_at = now() where user_id = u;
  return json_build_object('result','ok');
end $$;
alter table private.trackers enable row level security; alter table private.tracker_points enable row level security;
revoke all on private.trackers, private.tracker_points from public, anon, authenticated;
revoke execute on function public.tracker_create(), public.tracker_delete(), public.tracker_status(), public.tracker_fetch(timestamptz), public.tracker_ack(timestamptz,timestamptz), public.tracker_ingest(json) from public, anon, authenticated;
grant execute on function public.tracker_create(), public.tracker_delete(), public.tracker_status(), public.tracker_fetch(timestamptz), public.tracker_ack(timestamptz,timestamptz) to authenticated;
grant execute on function public.tracker_ingest(json) to anon;
