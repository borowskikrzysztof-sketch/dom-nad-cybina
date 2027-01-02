-- ===== SYNCHRONIZACJA PRZEJAZDÓW I WERYFIKACJA WYNIKÓW =====
-- Kolejność na kliencie: upsert_session → push_points (paczkami) → finalize_session. Każdy krok można bezpiecznie powtórzyć.

create or replace function public.upsert_session(p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare o public.tracking_sessions; tr uuid := nullif(p->>'trip_id','')::uuid; v int := coalesce((p->>'rev')::int,1);
begin
  if auth.uid() is null then raise exception 'Wymagane logowanie' using errcode='42501'; end if;
  select * into o from public.tracking_sessions where id = (p->>'id')::uuid for update;
  if o.id is not null and o.user_id <> auth.uid() then raise exception 'Brak dostępu' using errcode='42501'; end if;
  if o.id is not null and o.rev > v then return o.rev; end if; -- konflikt: serwer ma nowszą wersję, klient ją pobierze
  if (p->>'started_at')::timestamptz > now() + interval '10 minutes' then raise exception 'Data sesji z przyszłości'; end if;
  if tr is not null and not coalesce(private.is_member(private.trip_group(tr)), false) then tr := null; end if;
  insert into public.tracking_sessions(id,user_id,resort_id,trip_id,started_at,ended_at,totals,segments,rev)
  values ((p->>'id')::uuid, auth.uid(), p->>'resort_id', tr, (p->>'started_at')::timestamptz, (p->>'ended_at')::timestamptz, p->'totals', p->'segments', v)
  on conflict (id) do update set resort_id=excluded.resort_id, trip_id=excluded.trip_id, ended_at=excluded.ended_at, totals=excluded.totals, segments=excluded.segments, rev=excluded.rev;
  return v;
end $$;

-- punkt: [ms, lat, lon, alt, acc, spd, hdg, mock]
create or replace function public.push_points(p_session uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int; s public.tracking_sessions;
begin
  select * into s from public.tracking_sessions where id = p_session and user_id = auth.uid();
  if s.id is null then raise exception 'Brak dostępu' using errcode='42501'; end if;
  if jsonb_array_length(p) > 5000 then raise exception 'Za duża paczka'; end if;
  insert into public.gps_points(session_id,t,lat,lon,alt,acc,spd,hdg,mock)
  select p_session, to_timestamp((x->>0)::float8/1000), (x->>1)::float8, (x->>2)::float8, (x->>3)::real, (x->>4)::real, (x->>5)::real, (x->>6)::real, coalesce((x->>7)::int,0)=1
  from jsonb_array_elements(p) x
  where to_timestamp((x->>0)::float8/1000) between s.started_at - interval '1 minute' and least(coalesce(s.ended_at, now()), now()) + interval '10 minutes'
  on conflict do nothing;
  get diagnostics n = row_count; return n;
end $$;

-- Lustrzane odbicie src/core/geo.ts (pathDistance) i src/core/filter.ts (verifiedMaxSpeed). Zgodność pilnuje test tests/db.
create or replace function private.verify_run(p_run uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.runs; q record; n int := 0; has_anchor boolean := false;
  a_t float8; a_lat float8; a_lon float8; l_t float8; l_lat float8; l_lon float8; d float8; dist float8 := 0; dt float8;
  t1 float8; t2 float8; s1 float8; s2 float8; la1 float8; lo1 float8; ac1 float8; la2 float8; lo2 float8; ac2 float8; s float8; pos float8; v float8;
  vmax float8 := 0; moving float8 := 0; gaps float8 := 0; mocks int := 0; dop int := 0; h0 float8; h1 float8; fl text[] := '{}'; dur float8; drp float8;
begin
  select * into r from public.runs where id = p_run;
  for q in select extract(epoch from t)::float8 t, lat, lon, acc::float8 acc, spd::float8 spd, mock from public.gps_points
           where session_id = r.session_id and t between r.started_at and r.ended_at and acc between 0 and 40 order by gps_points.t loop
    n := n + 1; if q.mock then mocks := mocks + 1; end if;
    if not has_anchor then a_t:=q.t; a_lat:=q.lat; a_lon:=q.lon; has_anchor:=true;
    else
      dt := q.t - l_t;
      if dt > 60 then a_t:=q.t; a_lat:=q.lat; a_lon:=q.lon; gaps := gaps + dt;
      else
        d := private.haversine(a_lat,a_lon,q.lat,q.lon);
        if d >= 8 then
          if d / greatest(q.t - a_t, 0.5) <= 50 then dist := dist + d; end if;
          a_t:=q.t; a_lat:=q.lat; a_lon:=q.lon;
        end if;
      end if;
    end if;
    s := q.spd; if s is not null and s >= 0 then dop := dop + 1;
    elsif l_t is not null and q.t - l_t between 0.5 and 10 then s := private.haversine(l_lat,l_lon,q.lat,q.lon)/(q.t-l_t); else s := 0; end if;
    if l_t is not null and q.t - l_t <= 25 and (s + coalesce(s1,0))/2 > 0.7 then moving := moving + (q.t - l_t); end if;
    -- t2 = dwa odczyty wstecz
    if t2 is not null and q.t - t2 between 1.9 and 8 and greatest(ac2, ac1, q.acc) <= 20 then
      pos := (private.haversine(la2,lo2,q.lat,q.lon) + 0.5*least(ac2+q.acc,16))/(q.t-t2);
      v := least(s2, s1, s, pos*1.15);
      if v > vmax and v <= 50 then vmax := v; end if;
    end if;
    t2:=t1; s2:=s1; la2:=la1; lo2:=lo1; ac2:=ac1; t1:=q.t; s1:=s; la1:=q.lat; lo1:=q.lon; ac1:=q.acc;
    l_t:=q.t; l_lat:=q.lat; l_lon:=q.lon;
  end loop;
  if has_anchor and dist > 0 then d := private.haversine(a_lat,a_lon,l_lat,l_lon); if d < 8 then dist := dist + d; end if; end if;
  select percentile_cont(0.5) within group (order by alt) into h0 from (select alt from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at and alt is not null order by t limit 7) z;
  select percentile_cont(0.5) within group (order by alt) into h1 from (select alt from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at and alt is not null order by t desc limit 7) z;
  drp := greatest(0, coalesce(h0-h1,0)); dur := extract(epoch from r.ended_at - r.started_at);
  if n < 10 then fl := fl || 'too_few_points'::text; end if;
  if dist < 80 then fl := fl || 'too_short'::text; end if;
  if drp < 10 then fl := fl || 'no_descent'::text; end if;
  if dist > 0 and drp/dist < 0.025 then fl := fl || 'too_flat'::text; end if;
  if mocks > 0 then fl := fl || 'mock_location'::text; end if;
  if gaps > dur*0.5 then fl := fl || 'signal_gaps'::text; end if;
  if moving > 0 and dist/moving > 33 then fl := fl || 'too_fast'::text; end if;
  if r.manual and moving > 0 and dist/moving > 18 then fl := fl || 'manual_vehicle_suspect'::text; end if;
  if r.ended_at > now() + interval '10 minutes' then fl := fl || 'future'::text; end if;
  update public.runs set distance_m=dist, max_speed_ms=vmax, avg_speed_ms=case when moving>0 then dist/moving else 0 end, drop_m=drp, alt_start=h0, alt_end=h1,
    flags=fl, verified=cardinality(fl)=0, verified_at=now() where id = p_run;
end $$;

create or replace function private.award(u uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  for a in
    with m as (
      select count(*)::float8 runs_total, coalesce(sum(distance_m),0)::float8 distance_total, coalesce(sum(drop_m),0)::float8 drop_total,
             count(distinct (started_at at time zone 'Europe/Warsaw')::date)::float8 days_total, count(distinct resort_id)::float8 resorts_total,
             coalesce((select max(x) from (select sum(distance_m)::float8 x from public.runs where user_id=u and verified group by private.season_of((started_at at time zone 'Europe/Warsaw')::date)) z),0) distance_season
      from public.runs where user_id = u and verified)
    insert into public.user_achievements(user_id, achievement_id)
    select u, c.id from public.achievements c, m where (to_jsonb(m)->>c.metric)::float8 >= c.threshold
    on conflict do nothing returning achievement_id
  loop
    perform private.notify(array[u], 'achievement', 'Nowe osiągnięcie', (select title from public.achievements where id = a.achievement_id), jsonb_build_object('achievement_id', a.achievement_id));
  end loop;
end $$;

-- p_runs: [{id, started_at, ended_at, manual}] – serwer sam liczy resztę
create or replace function public.finalize_session(p_session uuid, p_runs jsonb) returns table(id uuid, verified boolean, flags text[], distance_m real, max_speed_ms real, avg_speed_ms real, drop_m real)
language plpgsql security definer set search_path = '' as $$
declare s public.tracking_sessions; x jsonb; rid uuid;
begin
  select * into s from public.tracking_sessions t where t.id = p_session and t.user_id = auth.uid() for update;
  if s.id is null then raise exception 'Brak dostępu' using errcode='42501'; end if;
  if jsonb_array_length(p_runs) > 300 then raise exception 'Za dużo zjazdów'; end if;
  delete from public.runs r where r.session_id = p_session;
  for x in select * from jsonb_array_elements(p_runs) loop
    rid := (x->>'id')::uuid;
    begin
      insert into public.runs(id,user_id,session_id,resort_id,started_at,ended_at,manual)
      values (rid, auth.uid(), p_session, s.resort_id, (x->>'started_at')::timestamptz, (x->>'ended_at')::timestamptz, coalesce((x->>'manual')::boolean,false));
      perform private.verify_run(rid);
    exception when exclusion_violation then
      id := rid; verified := false; flags := array['overlap']; distance_m := 0; max_speed_ms := 0; avg_speed_ms := 0; drop_m := 0; return next;
    when unique_violation then raise exception 'Zduplikowany identyfikator zjazdu' using errcode='23505';
    end;
  end loop;
  update public.tracking_sessions t set finalized_at = now() where t.id = p_session;
  perform private.award(auth.uid());
  return query select r.id, r.verified, r.flags, r.distance_m, r.max_speed_ms, r.avg_speed_ms, r.drop_m from public.runs r where r.session_id = p_session order by r.started_at;
end $$;

-- ===== RANKINGI =====
create or replace function private.scope_range(p_scope text, p_day date, p_trip uuid, p_season int, out d0 date, out d1 date) language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone 'Europe/Warsaw')::date;
begin
  case p_scope
    when 'day' then d0 := coalesce(p_day, today); d1 := d0;
    when 'trip' then select starts_on, ends_on into d0, d1 from public.trips where id = p_trip;
    when 'season' then d0 := make_date(coalesce(p_season, private.season_of(today)), 7, 1); d1 := (d0 + interval '1 year - 1 day')::date;
    else d0 := '2000-01-01'; d1 := '2100-01-01';
  end case;
end $$;

create or replace function public.group_ranking(p_group uuid, p_scope text, p_day date default null, p_trip uuid default null, p_season int default null)
returns table(metric text, place bigint, user_id uuid, name text, avatar_path text, value double precision, manual boolean, run_id uuid)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare a date; b date;
begin
  if not private.is_member(p_group) then raise exception 'Brak dostępu' using errcode='42501'; end if;
  if p_scope = 'trip' and private.trip_group(p_trip) is distinct from p_group then raise exception 'Brak dostępu' using errcode='42501'; end if;
  select d0, d1 into a, b from private.scope_range(p_scope, p_day, p_trip, p_season);
  return query
  with r as (
    select x.* from public.runs x join public.group_members m on m.user_id = x.user_id and m.group_id = p_group join public.profiles p on p.id = x.user_id
    where x.verified and (p.stats_visibility = 'groups' or p.id = auth.uid())
      and x.started_at >= a::timestamp at time zone 'Europe/Warsaw' and x.started_at < (b+1)::timestamp at time zone 'Europe/Warsaw'
      and (p_scope <> 'trip' or exists(select 1 from public.trip_members tm where tm.trip_id = p_trip and tm.user_id = x.user_id))),
  best as (select distinct on (r.user_id) r.user_id u, round((r.max_speed_ms*3.6)::numeric,1)::float8 v, r.manual mn, r.id rid from r where r.max_speed_ms > 0 order by r.user_id, r.max_speed_ms desc, r.started_at),
  tot as (select r.user_id u, sum(r.distance_m)::float8 v, bool_or(r.manual) mn from r group by r.user_id)
  select 'speed', rank() over (order by best.v desc), best.u, private.name_of(best.u), p.avatar_path, best.v, best.mn, best.rid from best join public.profiles p on p.id = best.u
  union all
  select 'distance', rank() over (order by round(tot.v::numeric,-1) desc), tot.u, private.name_of(tot.u), p.avatar_path, tot.v, tot.mn, null::uuid from tot join public.profiles p on p.id = tot.u
  order by 1 desc, 2, 4;
end $$;

-- zbiorcze statystyki osób (profil uczestnika, podsumowanie wyjazdu)
create or replace function public.people_stats(p_group uuid, p_scope text, p_day date default null, p_trip uuid default null, p_season int default null, p_user uuid default null)
returns table(user_id uuid, name text, avatar_path text, runs bigint, distance_m double precision, max_speed_ms double precision, drop_m double precision, days bigint, resorts bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare a date; b date;
begin
  if not private.is_member(p_group) then raise exception 'Brak dostępu' using errcode='42501'; end if;
  if p_scope = 'trip' and private.trip_group(p_trip) is distinct from p_group then raise exception 'Brak dostępu' using errcode='42501'; end if;
  select d0, d1 into a, b from private.scope_range(p_scope, p_day, p_trip, p_season);
  return query select p.id, private.name_of(p.id), p.avatar_path, count(x.id), coalesce(sum(x.distance_m),0)::float8, coalesce(max(x.max_speed_ms),0)::float8, coalesce(sum(x.drop_m),0)::float8,
      count(distinct (x.started_at at time zone 'Europe/Warsaw')::date), count(distinct x.resort_id)
    from public.group_members m join public.profiles p on p.id = m.user_id
    left join public.runs x on x.user_id = p.id and x.verified and x.started_at >= a::timestamp at time zone 'Europe/Warsaw' and x.started_at < (b+1)::timestamp at time zone 'Europe/Warsaw'
    where m.group_id = p_group and (p_user is null or p.id = p_user) and (p.stats_visibility = 'groups' or p.id = auth.uid())
      and (p_scope <> 'trip' or exists(select 1 from public.trip_members tm where tm.trip_id = p_trip and tm.user_id = p.id))
    group by p.id, p.avatar_path order by 5 desc;
end $$;

-- ===== LOKALIZACJA NA ŻYWO: jedna wysyłka trafia tylko do ekip, dla których zgoda jest włączona =====
create or replace function public.publish_location(p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.live_locations(user_id,group_id,lat,lon,alt,speed_ms,heading,accuracy,battery,activity,updated_at)
  select auth.uid(), m.group_id, (p->>'lat')::float8,(p->>'lon')::float8,(p->>'alt')::real,(p->>'speed')::real,(p->>'heading')::real,(p->>'accuracy')::real,(p->>'battery')::real,coalesce(p->>'activity','unknown'),now()
  from public.group_members m where m.user_id = auth.uid() and private.sharing_active(m.group_id, auth.uid())
  on conflict (user_id, group_id) do update set lat=excluded.lat, lon=excluded.lon, alt=excluded.alt, speed_ms=excluded.speed_ms, heading=excluded.heading, accuracy=excluded.accuracy, battery=excluded.battery, activity=excluded.activity, updated_at=now();
  get diagnostics n = row_count; return n;
end $$;
create or replace function public.stop_sharing() returns void language sql security definer set search_path = '' as $$
  update public.group_members set share_location = false, share_until = null where user_id = auth.uid();
  delete from public.live_locations where user_id = auth.uid(); $$;

-- ===== RODO =====
create or replace function public.export_my_data() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where id = auth.uid()),
    'groups', (select coalesce(jsonb_agg(to_jsonb(g) || jsonb_build_object('role', m.role)),'[]') from public.group_members m join public.groups g on g.id=m.group_id where m.user_id = auth.uid()),
    'sessions', (select coalesce(jsonb_agg(to_jsonb(s)),'[]') from public.tracking_sessions s where user_id = auth.uid()),
    'runs', (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from public.runs r where user_id = auth.uid()),
    'expenses', (select coalesce(jsonb_agg(to_jsonb(e)),'[]') from public.expenses e where paid_by = auth.uid() or created_by = auth.uid()),
    'photos', (select coalesce(jsonb_agg(to_jsonb(f)),'[]') from public.photos f where user_id = auth.uid()),
    'skipasses', (select coalesce(jsonb_agg(to_jsonb(k)),'[]') from public.skipasses k where user_id = auth.uid()),
    'achievements', (select coalesce(jsonb_agg(to_jsonb(a)),'[]') from public.user_achievements a where user_id = auth.uid())) $$;
create or replace function public.export_my_points(p_session uuid) returns table(t timestamptz, lat float8, lon float8, alt real, acc real, spd real) language sql stable security definer set search_path = '' as $$
  select g.t,g.lat,g.lon,g.alt,g.acc,g.spd from public.gps_points g join public.tracking_sessions s on s.id = g.session_id where s.id = p_session and s.user_id = auth.uid() order by g.t $$;
create or replace function public.delete_my_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Wymagane logowanie' using errcode='42501'; end if;
  delete from auth.users where id = auth.uid();
end $$;
-- czyszczenie surowych punktów i starych pozycji (uruchamiane przez pg_cron lub ręcznie); wyniki zjazdów zostają
create or replace function private.purge_old(p_days int default 400) returns void language sql security definer set search_path = '' as $$
  delete from public.gps_points g using public.tracking_sessions s where s.id = g.session_id and s.finalized_at < now() - make_interval(days => p_days);
  delete from public.live_locations where updated_at < now() - interval '12 hours';
  delete from public.notifications where created_at < now() - interval '90 days'; $$;
