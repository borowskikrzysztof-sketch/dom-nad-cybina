-- ===== POZYCJA NA ŻYWO Z OVERLAND =====
-- Wymaga dwóch zgód: osobnego przełącznika tutaj ORAZ udostępniania w ekipie. Tylko w promieniu 8 km od ośrodków – nigdy z domu ani z drogi.
alter table private.trackers add column live boolean not null default false, add column zones jsonb not null default '[]';
create or replace function public.tracker_live(p_on boolean, p_zones jsonb default '[]') returns void language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_zones) <> 'array' or jsonb_array_length(p_zones) > 200 then raise exception 'Zły format' using errcode='22023'; end if;
  update private.trackers set live = p_on, zones = p_zones where user_id = auth.uid();
  if not found and p_on then raise exception 'Najpierw utwórz połączenie'; end if;
  if not p_on then delete from public.live_locations where user_id = auth.uid(); end if;
end $$;
create or replace function private.tracker_publish(u uuid) returns void language plpgsql security definer set search_path = '' as $$
declare k private.trackers; p private.tracker_points; h float8; act text;
begin
  select * into k from private.trackers where user_id = u; if not k.live then return; end if;
  select * into p from private.tracker_points where user_id = u order by t desc limit 1;
  if p.t is null or p.t < now() - interval '15 minutes' then return; end if;
  if not exists(select 1 from jsonb_array_elements(k.zones) z where private.haversine(p.lat, p.lon, (z->>0)::float8, (z->>1)::float8) < 8000) then
    delete from public.live_locations where user_id = u; return; end if;
  select p.alt - x.alt into h from private.tracker_points x where x.user_id = u and x.t between p.t - interval '75 seconds' and p.t - interval '20 seconds' order by x.t limit 1;
  act := case when h > 8 then 'lift' when h < -8 then 'run' when coalesce(p.spd,0) < 1 then 'rest' else 'unknown' end;
  insert into public.live_locations(user_id,group_id,lat,lon,alt,speed_ms,heading,accuracy,battery,activity,updated_at)
  select u, m.group_id, p.lat, p.lon, p.alt, p.spd, p.hdg, p.acc, null, act, p.t from public.group_members m where m.user_id = u and private.sharing_active(m.group_id, u)
  on conflict (user_id, group_id) do update set lat=excluded.lat, lon=excluded.lon, alt=excluded.alt, speed_ms=excluded.speed_ms, heading=excluded.heading, accuracy=excluded.accuracy, battery=excluded.battery, activity=excluded.activity, updated_at=excluded.updated_at
    where public.live_locations.updated_at < excluded.updated_at;
end $$;
create or replace function public.tracker_delete() returns void language sql security definer set search_path = '' as $$
  delete from public.live_locations where user_id = auth.uid() and exists(select 1 from private.trackers where user_id = auth.uid() and live);
  delete from private.trackers where user_id = auth.uid(); delete from private.tracker_points where user_id = auth.uid(); $$;
create or replace function public.tracker_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('on', exists(select 1 from private.trackers where user_id = auth.uid()), 'last_at', (select last_at from private.trackers where user_id = auth.uid()),
    'live', coalesce((select live from private.trackers where user_id = auth.uid()), false), 'waiting', (select count(*) from private.tracker_points where user_id = auth.uid())) $$;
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
  perform private.tracker_publish(u);
  return json_build_object('result','ok');
end $$;
revoke execute on function public.tracker_live(boolean,jsonb), private.tracker_publish(uuid) from public, anon, authenticated;
grant execute on function public.tracker_live(boolean,jsonb) to authenticated;
