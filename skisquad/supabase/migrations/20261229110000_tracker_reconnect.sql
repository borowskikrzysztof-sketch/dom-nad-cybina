-- ===== PONOWNE POŁĄCZENIE OVERLAND NIE ZATYKA KOLEJKI =====
-- Stary kod po „Połącz ponownie” działa jeszcze 12 godzin, a po „Wyłącz i usuń” tylko dla pomiarów sprzed wyłączenia (i tylko jeśli właściciel połączy się znów).
create table private.tracker_old (token_hash text primary key, user_id uuid not null references auth.users(id) on delete cascade, until timestamptz not null);
alter table private.tracker_old enable row level security;
create or replace function public.tracker_create() returns text language plpgsql security definer set search_path = '' as $$
declare k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then raise exception 'Wymagane logowanie' using errcode='42501'; end if;
  delete from private.tracker_old where user_id = auth.uid() and until < now() - interval '14 days';
  insert into private.tracker_old(token_hash, user_id, until) select token_hash, user_id, now() + interval '12 hours' from private.trackers where user_id = auth.uid() on conflict do nothing;
  insert into private.trackers(user_id, token_hash) values (auth.uid(), encode(sha256(convert_to(k,'UTF8')),'hex'))
  on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now(), last_at = null;
  return k;
end $$;
create or replace function public.tracker_delete() returns void language sql security definer set search_path = '' as $$
  delete from public.live_locations where user_id = auth.uid() and exists(select 1 from private.trackers where user_id = auth.uid() and live);
  update private.tracker_old set until = least(until, now()) where user_id = auth.uid();
  insert into private.tracker_old(token_hash, user_id, until) select token_hash, user_id, now() from private.trackers where user_id = auth.uid() on conflict do nothing;
  delete from private.trackers where user_id = auth.uid(); delete from private.tracker_points where user_id = auth.uid(); $$;
create or replace function public.tracker_ingest(json) returns json language plpgsql security definer set search_path = '' as $$
declare b jsonb := $1::jsonb; ks text[]; u uuid; cur boolean := true; f jsonb; c jsonb; pr jsonb; ts timestamptz; la float8; lo float8;
begin
  if jsonb_typeof(b->'locations') is distinct from 'array' then raise exception 'Zły format' using errcode='22023'; end if;
  if jsonb_array_length(b->'locations') = 0 then return json_build_object('result','ok'); end if;
  if jsonb_array_length(b->'locations') > 5000 then raise exception 'Za duża paczka' using errcode='22023'; end if;
  -- Overland dokleja kod w chwili pomiaru, więc po ponownym połączeniu na początku kolejki leżą punkty ze starym kodem. Wystarczy jeden aktualny w paczce.
  select array_agg(distinct encode(sha256(convert_to(x.value->'properties'->>'device_id','UTF8')),'hex')) into ks from jsonb_array_elements(b->'locations') x where coalesce(x.value->'properties'->>'device_id','') <> '';
  select user_id into u from private.trackers where token_hash = any(ks) limit 1;
  if u is null then
    -- cała paczka ze starym kodem: tylko gdy właściciel ma działające połączenie, a najstarszy pomiar powstał przed wygaśnięciem kodu
    cur := false;
    select o.user_id into u from private.tracker_old o join private.trackers a on a.user_id = o.user_id where o.token_hash = any(ks)
      and exists(select 1 from jsonb_array_elements(b->'locations') x where pg_input_is_valid(x.value->'properties'->>'timestamp','timestamptz') and (x.value->'properties'->>'timestamp')::timestamptz <= o.until) limit 1;
  end if;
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
  update private.trackers set last_at = now() where user_id = u and cur;
  perform private.tracker_publish(u);
  return json_build_object('result','ok');
end $$;
