-- PLIK GENEROWANY (npm run sql). Całość wklej w Supabase → SQL Editor → Run. Tylko na nowym, pustym projekcie.
begin;
-- SkiSquad: schemat bazy. Zasada: klient NIGDY nie zapisuje zweryfikowanych wyników – robi to serwer.
create extension if not exists btree_gist;
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  nickname text check (char_length(nickname) <= 24),
  avatar_path text,
  sport text not null default 'ski' check (sport in ('ski','snowboard')),
  level text not null default 'intermediate' check (level in ('beginner','intermediate','advanced','expert')),
  stats_visibility text not null default 'groups' check (stats_visibility in ('groups','private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 50),
  photo_path text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin','member')),
  -- świadoma zgoda na udostępnianie lokalizacji TEJ ekipie; domyślnie wyłączona
  share_location boolean not null default false,
  share_until timestamptz,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.group_members(user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  code text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null default now() + interval '14 days',
  max_uses int not null default 50 check (max_uses between 1 and 200),
  uses int not null default 0,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.invitations(group_id);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  resort_id text,
  starts_on date not null,
  ends_on date not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 60)
);
create index on public.trips(group_id, starts_on desc);
create table public.trip_members (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index on public.trip_members(user_id);

create table public.tracking_sessions (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  resort_id text,
  trip_id uuid references public.trips(id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz,
  totals jsonb,
  segments jsonb,
  -- numer wersji nadawany przez telefon; starsza wersja nigdy nie nadpisuje nowszej
  rev int not null default 1,
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
create index on public.tracking_sessions(user_id, started_at desc);

create table public.gps_points (
  session_id uuid not null references public.tracking_sessions(id) on delete cascade,
  t timestamptz not null,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  alt real, acc real not null, spd real, hdg real,
  mock boolean not null default false,
  primary key (session_id, t)
);

create table public.runs (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid not null references public.tracking_sessions(id) on delete cascade,
  resort_id text,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  manual boolean not null default false,
  -- poniższe kolumny liczy wyłącznie serwer z surowych punktów
  distance_m real not null default 0,
  max_speed_ms real not null default 0,
  avg_speed_ms real not null default 0,
  drop_m real not null default 0,
  alt_start real, alt_end real,
  verified boolean not null default false,
  flags text[] not null default '{}',
  verified_at timestamptz,
  check (ended_at > started_at),
  -- ten sam człowiek nie może zjeżdżać dwa razy jednocześnie (dwa telefony, powtórzona wysyłka)
  constraint runs_no_overlap exclude using gist (user_id with =, tstzrange(started_at, ended_at) with &&)
);
create index runs_rank_idx on public.runs(user_id, started_at) where verified;
create index on public.runs(session_id);

create table public.live_locations (
  user_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  alt real, speed_ms real, heading real, accuracy real, battery real,
  activity text not null default 'unknown',
  updated_at timestamptz not null default now(),
  primary key (user_id, group_id)
);
create index on public.live_locations(group_id);

create table public.meeting_points (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  label text not null check (char_length(label) <= 80),
  lat double precision not null, lon double precision not null,
  meet_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.meeting_points(group_id);

create table public.achievements (
  id text primary key, title text not null, description text not null,
  metric text not null check (metric in ('runs_total','distance_total','distance_season','days_total','resorts_total','drop_total')),
  threshold double precision not null, sort int not null default 0
);
create table public.user_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

create table public.expenses (
  id uuid primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 80),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 100000000),
  currency text not null default 'PLN' check (currency in ('PLN','EUR','CZK')),
  paid_by uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  settlement boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.expenses(trip_id);
create table public.expense_participants (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  share_cents bigint not null check (share_cents >= 0),
  primary key (expense_id, user_id)
);
create index on public.expense_participants(user_id);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  path text not null unique,
  caption text check (char_length(caption) <= 200),
  created_at timestamptz not null default now()
);
create index on public.photos(trip_id, created_at desc);

create table public.skipasses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  resort_id text, label text not null check (char_length(label) <= 60),
  code text, valid_from date, valid_to date, image_path text,
  created_at timestamptz not null default now()
);
create index on public.skipasses(user_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null, title text not null, body text not null default '',
  data jsonb not null default '{}', read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications(user_id, created_at desc);
create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text, updated_at timestamptz not null default now()
);
create index on public.push_tokens(user_id);

insert into public.achievements(id,title,description,metric,threshold,sort) values
 ('first-run','Pierwszy zjazd','Zarejestruj swój pierwszy zjazd','runs_total',1,1),
 ('km-10','Pierwsze 10 km','Przejedź łącznie 10 km','distance_total',10000,2),
 ('km-100-season','100 km w sezonie','Przejedź 100 km w jednym sezonie','distance_season',100000,3),
 ('km-500-season','500 km w sezonie','Przejedź 500 km w jednym sezonie','distance_season',500000,4),
 ('runs-100','100 zjazdów','Zalicz łącznie 100 zjazdów','runs_total',100,5),
 ('days-10','10 dni na stoku','Spędź na stoku 10 dni','days_total',10,6),
 ('resorts-5','5 ośrodków','Odwiedź 5 różnych ośrodków','resorts_total',5,7),
 ('everest','Everest w dół','Zjedź łącznie 8849 m przewyższenia','drop_total',8849,8);
-- Funkcje pomocnicze (schemat private: niedostępny przez API) i RPC.
create or replace function private.is_member(g uuid, u uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.group_members m where m.group_id = g and m.user_id = u) $$;
create or replace function private.is_admin(g uuid, u uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.group_members m where m.group_id = g and m.user_id = u and m.role = 'admin') $$;
create or replace function private.shares_group(a uuid, b uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = '' as
$$ select a = b or exists(select 1 from public.group_members x join public.group_members y using (group_id) where x.user_id = a and y.user_id = b) $$;
create or replace function private.trip_group(t uuid) returns uuid
language sql stable security definer set search_path = '' as $$ select group_id from public.trips where id = t $$;
create or replace function private.sharing_active(g uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.group_members m where m.group_id = g and m.user_id = u and m.share_location and (m.share_until is null or m.share_until > now())) $$;
create or replace function private.season_of(d date) returns int language sql immutable set search_path = '' as
$$ select case when extract(month from d) >= 7 then extract(year from d)::int else extract(year from d)::int - 1 end $$;
create or replace function private.haversine(lat1 float8, lon1 float8, lat2 float8, lon2 float8) returns float8
language sql immutable parallel safe set search_path = '' as
$$ select 2*6371008.8*asin(least(1, sqrt(sin(radians(lat2-lat1)/2)^2 + cos(radians(lat1))*cos(radians(lat2))*sin(radians(lon2-lon1)/2)^2))) $$;

create or replace function private.notify(users uuid[], p_type text, p_title text, p_body text, p_data jsonb default '{}') returns void
language sql security definer set search_path = '' as
$$ insert into public.notifications(user_id,type,title,body,data) select distinct u, p_type, p_title, p_body, p_data from unnest(users) u where u is not null $$;
create or replace function private.name_of(u uuid) returns text language sql stable security definer set search_path = '' as
$$ select coalesce(nullif(display_name,''), nickname, 'Ktoś') from public.profiles where id = u $$;

-- profil powstaje automatycznie z kontem
create or replace function private.on_auth_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name) values (new.id, left(coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), 40)) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.on_auth_user();

-- ===== EKIPY =====
create or replace function private.new_code() returns text language plpgsql volatile set search_path = '' as $$
declare abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; h text; r text := '';
begin
  h := encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex');
  for i in 0..7 loop r := r || substr(abc, (('x' || substr(h, i*2+1, 2))::bit(8)::int) % 32 + 1, 1); end loop;
  return r;
end $$;

create or replace function public.create_group(p_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'Wymagane logowanie' using errcode = '42501'; end if;
  if (select count(*) from public.groups where created_by = auth.uid()) >= 30 then raise exception 'Osiągnięto limit ekip'; end if;
  insert into public.groups(name, created_by) values (trim(p_name), auth.uid()) returning id into g;
  insert into public.group_members(group_id, user_id, role) values (g, auth.uid(), 'admin');
  return g;
end $$;

create or replace function public.create_invitation(p_group uuid, p_days int default 14) returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not private.is_member(p_group) then raise exception 'Brak dostępu' using errcode = '42501'; end if;
  select code into c from public.invitations where group_id = p_group and not revoked and expires_at > now() + interval '1 day' and uses < max_uses order by created_at desc limit 1;
  if c is null then
    c := private.new_code();
    insert into public.invitations(group_id, code, created_by, expires_at) values (p_group, c, auth.uid(), now() + make_interval(days => least(greatest(p_days,1),60)));
  end if;
  return c;
end $$;

create or replace function public.join_group(p_code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.invitations; n int;
begin
  if auth.uid() is null then raise exception 'Wymagane logowanie' using errcode = '42501'; end if;
  select * into i from public.invitations where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')) for update;
  if i.id is null or i.revoked or i.expires_at < now() then raise exception 'Kod jest nieprawidłowy lub wygasł'; end if;
  if private.is_member(i.group_id) then return i.group_id; end if;
  if i.uses >= i.max_uses then raise exception 'Kod został już wykorzystany'; end if;
  select count(*) into n from public.group_members where group_id = i.group_id;
  if n >= 50 then raise exception 'Ekipa jest pełna'; end if;
  insert into public.group_members(group_id, user_id) values (i.group_id, auth.uid());
  update public.invitations set uses = uses + 1 where id = i.id;
  perform private.notify(array(select user_id from public.group_members where group_id = i.group_id and user_id <> auth.uid()), 'member_joined',
    'Nowa osoba w ekipie', private.name_of(auth.uid()) || ' dołącza do: ' || (select name from public.groups where id = i.group_id), jsonb_build_object('group_id', i.group_id));
  return i.group_id;
end $$;

-- opuszczenie/usunięcie: ekipa nigdy nie zostaje bez administratora, pusta ekipa znika
create or replace function private.after_member_gone() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.live_locations where group_id = old.group_id and user_id = old.user_id;
  if not exists(select 1 from public.group_members where group_id = old.group_id) then delete from public.groups where id = old.group_id;
  elsif not exists(select 1 from public.group_members where group_id = old.group_id and role = 'admin') then
    update public.group_members set role = 'admin' where (group_id, user_id) = (select group_id, user_id from public.group_members where group_id = old.group_id order by joined_at, user_id limit 1);
  end if;
  return null;
end $$;
create trigger group_member_gone after delete on public.group_members for each row execute function private.after_member_gone();

-- członek może zmienić tylko SWOJĄ zgodę na lokalizację; role zmienia administrator
create or replace function private.guard_member_update() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.group_id <> old.group_id or new.user_id <> old.user_id or new.joined_at <> old.joined_at then raise exception 'Niedozwolona zmiana' using errcode='42501'; end if;
  -- pg_trigger_depth() > 1: zmiana wykonana przez system (np. następca po usunięciu konta administratora)
  if auth.uid() is not null and pg_trigger_depth() = 1 then
    if new.role <> old.role and not private.is_admin(old.group_id) then raise exception 'Tylko administrator zmienia role' using errcode='42501'; end if;
    if (new.share_location, new.share_until) is distinct from (old.share_location, old.share_until) and auth.uid() <> old.user_id then raise exception 'Zgodę na lokalizację zmienia tylko właściciel' using errcode='42501'; end if;
  end if;
  if new.role = 'member' and old.role = 'admin' and not exists(select 1 from public.group_members where group_id = old.group_id and role='admin' and user_id <> old.user_id) then raise exception 'Ekipa musi mieć administratora'; end if;
  return new;
end $$;
create trigger group_member_guard before update on public.group_members for each row execute function private.guard_member_update();
-- wyłączenie zgody natychmiast kasuje ostatnią pozycję
create or replace function private.after_share_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.share_location then delete from public.live_locations where group_id = new.group_id and user_id = new.user_id; end if;
  return null;
end $$;
create trigger group_member_share after update of share_location on public.group_members for each row execute function private.after_share_change();

-- ===== WYJAZDY / SPOTKANIA / POWIADOMIENIA =====
create or replace function private.after_trip() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is not null then insert into public.trip_members(trip_id, user_id) values (new.id, new.created_by) on conflict do nothing; end if;
  perform private.notify(array(select user_id from public.group_members where group_id = new.group_id and user_id is distinct from new.created_by), 'trip_created', 'Nowy wyjazd: ' || new.name,
    to_char(new.starts_on,'DD.MM') || '–' || to_char(new.ends_on,'DD.MM.YYYY'), jsonb_build_object('trip_id', new.id, 'group_id', new.group_id));
  return null;
end $$;
create trigger trip_created after insert on public.trips for each row execute function private.after_trip();
create or replace function private.after_meeting() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(array(select user_id from public.group_members where group_id = new.group_id and user_id is distinct from new.created_by), 'meeting_point', 'Miejsce spotkania: ' || new.label,
    private.name_of(new.created_by) || coalesce(' – godz. ' || to_char(new.meet_at at time zone 'Europe/Warsaw','HH24:MI'), ''), jsonb_build_object('group_id', new.group_id, 'lat', new.lat, 'lon', new.lon));
  return null;
end $$;
create trigger meeting_created after insert on public.meeting_points for each row execute function private.after_meeting();

-- ===== WYDATKI =====
create or replace function public.add_expense(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare g uuid; e uuid := (p->>'id')::uuid; amt bigint := (p->>'amount_cents')::bigint; payer uuid := (p->>'paid_by')::uuid; s bigint;
begin
  g := private.trip_group((p->>'trip_id')::uuid);
  if g is null or not private.is_member(g) then raise exception 'Brak dostępu' using errcode='42501'; end if;
  if exists(select 1 from public.expenses where id = e) then return e; end if; -- ponowna wysyłka z kolejki offline
  select coalesce(sum((x->>'share_cents')::bigint),0) into s from jsonb_array_elements(p->'participants') x;
  if s <> amt then raise exception 'Suma udziałów (%) nie zgadza się z kwotą (%)', s, amt; end if;
  if not private.is_member(g, payer) or exists(select 1 from jsonb_array_elements(p->'participants') x where not private.is_member(g, (x->>'user_id')::uuid)) then raise exception 'Uczestnik spoza ekipy' using errcode='42501'; end if;
  insert into public.expenses(id,trip_id,title,amount_cents,currency,paid_by,created_by,settlement)
    values (e,(p->>'trip_id')::uuid,trim(p->>'title'),amt,coalesce(p->>'currency','PLN'),payer,auth.uid(),coalesce((p->>'settlement')::boolean,false));
  insert into public.expense_participants(expense_id,user_id,share_cents) select e,(x->>'user_id')::uuid,(x->>'share_cents')::bigint from jsonb_array_elements(p->'participants') x;
  perform private.notify(array(select (x->>'user_id')::uuid from jsonb_array_elements(p->'participants') x where (x->>'user_id')::uuid <> auth.uid()), 'expense', 'Nowy wydatek: ' || trim(p->>'title'),
    private.name_of(auth.uid()) || ' dodaje ' || to_char(amt/100.0,'FM999990D00') || ' ' || coalesce(p->>'currency','PLN'), jsonb_build_object('trip_id', p->>'trip_id'));
  return e;
end $$;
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
-- ===== UPRAWNIENIA: domyślnie nic, potem minimum =====
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop; end $$;
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
alter default privileges in schema public revoke execute on functions from public;

grant execute on function private.is_member(uuid,uuid), private.is_admin(uuid,uuid), private.shares_group(uuid,uuid), private.trip_group(uuid), private.sharing_active(uuid,uuid) to authenticated;
grant execute on function public.create_group(text), public.create_invitation(uuid,int), public.join_group(text), public.add_expense(jsonb), public.upsert_session(jsonb), public.push_points(uuid,jsonb),
  public.finalize_session(uuid,jsonb), public.group_ranking(uuid,text,date,uuid,int), public.people_stats(uuid,text,date,uuid,int,uuid), public.publish_location(jsonb), public.stop_sharing(),
  public.export_my_data(), public.export_my_points(uuid), public.delete_my_account() to authenticated;

grant select on public.profiles, public.groups, public.group_members, public.invitations, public.trips, public.trip_members, public.tracking_sessions, public.gps_points, public.runs, public.live_locations,
  public.meeting_points, public.achievements, public.user_achievements, public.expenses, public.expense_participants, public.photos, public.skipasses, public.notifications, public.push_tokens to authenticated;
grant update (display_name,nickname,avatar_path,sport,level,stats_visibility,updated_at) on public.profiles to authenticated;
grant update (name,photo_path) on public.groups to authenticated; grant delete on public.groups to authenticated;
grant update (role,share_location,share_until) on public.group_members to authenticated; grant delete on public.group_members to authenticated;
grant update (revoked) on public.invitations to authenticated;
grant insert (id,group_id,name,resort_id,starts_on,ends_on,created_by), update (name,resort_id,starts_on,ends_on), delete on public.trips to authenticated;
grant insert (trip_id,user_id), delete on public.trip_members to authenticated;
grant delete on public.tracking_sessions, public.live_locations, public.expenses, public.meeting_points, public.photos, public.notifications to authenticated;
grant insert (group_id,label,lat,lon,meet_at,created_by) on public.meeting_points to authenticated;
grant insert (trip_id,user_id,path,caption) on public.photos to authenticated;
grant insert, update, delete on public.skipasses, public.push_tokens to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy p_sel on public.profiles for select to authenticated using (private.shares_group(id));
create policy p_upd on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy g_sel on public.groups for select to authenticated using (private.is_member(id));
create policy g_upd on public.groups for update to authenticated using (private.is_admin(id)) with check (private.is_admin(id));
create policy g_del on public.groups for delete to authenticated using (private.is_admin(id));
create policy gm_sel on public.group_members for select to authenticated using (private.is_member(group_id));
create policy gm_upd on public.group_members for update to authenticated using (user_id = auth.uid() or private.is_admin(group_id));
create policy gm_del on public.group_members for delete to authenticated using (user_id = auth.uid() or private.is_admin(group_id));
create policy i_sel on public.invitations for select to authenticated using (private.is_member(group_id));
create policy i_upd on public.invitations for update to authenticated using (private.is_admin(group_id) or created_by = auth.uid());
create policy t_sel on public.trips for select to authenticated using (private.is_member(group_id));
create policy t_ins on public.trips for insert to authenticated with check (private.is_member(group_id) and created_by = auth.uid());
create policy t_upd on public.trips for update to authenticated using (private.is_member(group_id) and (created_by = auth.uid() or private.is_admin(group_id)));
create policy t_del on public.trips for delete to authenticated using (private.is_member(group_id) and (created_by = auth.uid() or private.is_admin(group_id)));
create policy tm_sel on public.trip_members for select to authenticated using (private.is_member(private.trip_group(trip_id)));
create policy tm_ins on public.trip_members for insert to authenticated with check (private.is_member(private.trip_group(trip_id)) and private.is_member(private.trip_group(trip_id), user_id) and (user_id = auth.uid() or private.is_admin(private.trip_group(trip_id))));
create policy tm_del on public.trip_members for delete to authenticated using (user_id = auth.uid() or private.is_admin(private.trip_group(trip_id)));
-- surowa historia i ślad GPS: wyłącznie właściciel
create policy s_sel on public.tracking_sessions for select to authenticated using (user_id = auth.uid());
create policy s_del on public.tracking_sessions for delete to authenticated using (user_id = auth.uid());
create policy gp_sel on public.gps_points for select to authenticated using (exists(select 1 from public.tracking_sessions s where s.id = session_id and s.user_id = auth.uid()));
create policy r_sel on public.runs for select to authenticated using (user_id = auth.uid());
create policy l_sel on public.live_locations for select to authenticated using (user_id = auth.uid() or (private.is_member(group_id) and private.sharing_active(group_id, user_id)));
create policy l_del on public.live_locations for delete to authenticated using (user_id = auth.uid());
create policy mp_sel on public.meeting_points for select to authenticated using (private.is_member(group_id));
create policy mp_ins on public.meeting_points for insert to authenticated with check (private.is_member(group_id) and created_by = auth.uid());
create policy mp_del on public.meeting_points for delete to authenticated using (private.is_member(group_id));
create policy a_sel on public.achievements for select to authenticated using (true);
create policy ua_sel on public.user_achievements for select to authenticated using (private.shares_group(user_id));
create policy e_sel on public.expenses for select to authenticated using (private.is_member(private.trip_group(trip_id)));
create policy e_del on public.expenses for delete to authenticated using (private.is_member(private.trip_group(trip_id)) and (created_by = auth.uid() or private.is_admin(private.trip_group(trip_id))));
create policy ep_sel on public.expense_participants for select to authenticated using (exists(select 1 from public.expenses e where e.id = expense_id and private.is_member(private.trip_group(e.trip_id))));
create policy ph_sel on public.photos for select to authenticated using (private.is_member(private.trip_group(trip_id)));
create policy ph_ins on public.photos for insert to authenticated with check (user_id = auth.uid() and private.is_member(private.trip_group(trip_id)) and path like trip_id::text || '/' || auth.uid()::text || '/%');
create policy ph_del on public.photos for delete to authenticated using (user_id = auth.uid() or private.is_admin(private.trip_group(trip_id)));
create policy sk_all on public.skipasses for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy n_sel on public.notifications for select to authenticated using (user_id = auth.uid());
create policy n_upd on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy n_del on public.notifications for delete to authenticated using (user_id = auth.uid());
create policy pt_all on public.push_tokens for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ===== STORAGE (wszystkie kubełki prywatne; aplikacja używa podpisanych adresów) =====
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('avatars','avatars',false,2097152,array['image/jpeg','image/png','image/webp']),('group-photos','group-photos',false,2097152,array['image/jpeg','image/png','image/webp']),
 ('trip-photos','trip-photos',false,6291456,array['image/jpeg','image/png','image/webp']),('skipasses','skipasses',false,4194304,array['image/jpeg','image/png','image/webp']) on conflict do nothing;
create or replace function private.uuid_or_null(t text) returns uuid language plpgsql immutable set search_path = '' as $$ begin return t::uuid; exception when others then return null; end $$;
grant execute on function private.uuid_or_null(text) to authenticated;
create policy ss_av_sel on storage.objects for select to authenticated using (bucket_id='avatars' and private.shares_group(private.uuid_or_null((storage.foldername(name))[1])));
create policy ss_av_ins on storage.objects for insert to authenticated with check (bucket_id='avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy ss_av_del on storage.objects for delete to authenticated using (bucket_id='avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy ss_gp_sel on storage.objects for select to authenticated using (bucket_id='group-photos' and private.is_member(private.uuid_or_null((storage.foldername(name))[1])));
create policy ss_gp_ins on storage.objects for insert to authenticated with check (bucket_id='group-photos' and private.is_admin(private.uuid_or_null((storage.foldername(name))[1])));
create policy ss_gp_del on storage.objects for delete to authenticated using (bucket_id='group-photos' and private.is_admin(private.uuid_or_null((storage.foldername(name))[1])));
create policy ss_tp_sel on storage.objects for select to authenticated using (bucket_id='trip-photos' and private.is_member(private.trip_group(private.uuid_or_null((storage.foldername(name))[1]))));
create policy ss_tp_ins on storage.objects for insert to authenticated with check (bucket_id='trip-photos' and private.is_member(private.trip_group(private.uuid_or_null((storage.foldername(name))[1]))) and (storage.foldername(name))[2] = auth.uid()::text);
create policy ss_tp_del on storage.objects for delete to authenticated using (bucket_id='trip-photos' and ((storage.foldername(name))[2] = auth.uid()::text or private.is_admin(private.trip_group(private.uuid_or_null((storage.foldername(name))[1])))));
create policy ss_sk_all on storage.objects for all to authenticated using (bucket_id='skipasses' and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id='skipasses' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===== REALTIME (respektuje powyższe RLS) =====
alter publication supabase_realtime add table public.live_locations, public.notifications, public.meeting_points, public.group_members;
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
-- ===== ZJAZDY ZE ŚLADU ZGRUBNEGO =====
create or replace function private.verify_run(p_run uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.runs; q record; n int := 0; has_anchor boolean := false;
  a_t float8; a_lat float8; a_lon float8; l_t float8; l_lat float8; l_lon float8; d float8; dist float8 := 0; dt float8;
  t1 float8; t2 float8; s1 float8; s2 float8; la1 float8; lo1 float8; ac1 float8; la2 float8; lo2 float8; ac2 float8; s float8; pos float8; v float8;
  vmax float8 := 0; moving float8 := 0; gaps float8 := 0; mocks int := 0; dop int := 0; h0 float8; h1 float8; fl text[] := '{}'; dur float8; drp float8;
  tot int; bad int; sure int; sp float8; dz float8;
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
  -- Ślad zgrubny (telefon podawał pozycje z Wi-Fi i nadajników): zjazd potwierdza spadek wysokości, dystans jest dolnym oszacowaniem.
  -- Lustrzane odbicie coarseStats z src/core/coarse.ts. Prędkość nadal wyłącznie z dokładnych odczytów.
  select count(*), count(*) filter (where acc > 40), count(*) filter (where acc <= 20 and spd >= 0) into tot, bad, sure
    from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at;
  if not r.manual and tot >= 5 and bad >= 0.15*tot and sure < 0.5*dur and dur between 30 and 900 and mocks = 0 and not fl && array['too_fast','future'] then
    select max(a)-min(a) into dz from (select distinct on (floor(extract(epoch from t)/15)) alt a from public.gps_points
      where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 and acc > 0 order by floor(extract(epoch from t)/15), acc, t) z;
    if coalesce(dz,0) >= 50 then
      select max(private.haversine(x.lat,x.lon,y.lat,y.lon) - (x.acc+y.acc)/2) into sp from public.gps_points x join public.gps_points y on y.session_id=x.session_id and y.t > x.t
        where x.session_id=r.session_id and x.t between r.started_at and r.ended_at and y.t between r.started_at and r.ended_at and x.acc between 0 and 150 and y.acc between 0 and 150;
      drp := greatest(drp, dz); dist := greatest(dist, coalesce(sp,0), drp*4); moving := dur;
      if dist/dur <= 33 then fl := array['approx']; end if;
    end if;
  end if;
  update public.runs set distance_m=dist, max_speed_ms=vmax, avg_speed_ms=case when moving>0 then dist/moving else 0 end, drop_m=drp, alt_start=h0, alt_end=h1,
    flags=fl, verified=(fl <@ array['approx']), verified_at=now() where id = p_run;
end $$;
-- Ponowna wysyłka przeliczonej jazdy może poprawić wysokość punktu (niektóre telefony z Androidem podają zawieszoną wartość).
-- Pozycja, czas, prędkość i dokładność raz przysłanego punktu pozostają niezmienne.
create or replace function public.push_points(p_session uuid, p jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int; s public.tracking_sessions;
begin
  select * into s from public.tracking_sessions where id = p_session and user_id = auth.uid();
  if s.id is null then raise exception 'Brak dostępu' using errcode='42501'; end if;
  if jsonb_array_length(p) > 5000 then raise exception 'Za duża paczka'; end if;
  insert into public.gps_points as g(session_id,t,lat,lon,alt,acc,spd,hdg,mock)
  select distinct on (1,2) p_session, to_timestamp((x->>0)::float8/1000), (x->>1)::float8, (x->>2)::float8, (x->>3)::real, (x->>4)::real, (x->>5)::real, (x->>6)::real, coalesce((x->>7)::int,0)=1
  from jsonb_array_elements(p) x
  where to_timestamp((x->>0)::float8/1000) between s.started_at - interval '1 minute' and least(coalesce(s.ended_at, now()), now()) + interval '10 minutes'
  on conflict (session_id,t) do update set alt = excluded.alt where g.alt is distinct from excluded.alt and excluded.alt is not null;
  get diagnostics n = row_count; return n;
end $$;
-- iPhone bez GPS potrafi przysłać z całego zjazdu 3–4 pomiary. Dowodem jest spadek wysokości (co najmniej 50 m), więc wystarczą trzy.
create or replace function private.verify_run(p_run uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.runs; q record; n int := 0; has_anchor boolean := false;
  a_t float8; a_lat float8; a_lon float8; l_t float8; l_lat float8; l_lon float8; d float8; dist float8 := 0; dt float8;
  t1 float8; t2 float8; s1 float8; s2 float8; la1 float8; lo1 float8; ac1 float8; la2 float8; lo2 float8; ac2 float8; s float8; pos float8; v float8;
  vmax float8 := 0; moving float8 := 0; gaps float8 := 0; mocks int := 0; dop int := 0; h0 float8; h1 float8; fl text[] := '{}'; dur float8; drp float8;
  tot int; bad int; sure int; sp float8; dz float8;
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
  -- Ślad zgrubny (telefon podawał pozycje z Wi-Fi i nadajników): zjazd potwierdza spadek wysokości, dystans jest dolnym oszacowaniem.
  -- Lustrzane odbicie coarseStats z src/core/coarse.ts. Prędkość nadal wyłącznie z dokładnych odczytów.
  select count(*), count(*) filter (where acc > 40), count(*) filter (where acc <= 20 and spd >= 0) into tot, bad, sure
    from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at;
  if not r.manual and tot >= 3 and bad >= 0.15*tot and sure < 0.5*dur and dur between 30 and 900 and mocks = 0 and not fl && array['too_fast','future'] then
    select max(a)-min(a) into dz from (select distinct on (floor(extract(epoch from t)/15)) alt a from public.gps_points
      where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 and acc > 0 order by floor(extract(epoch from t)/15), acc, t) z;
    if coalesce(dz,0) >= 50 then
      select max(private.haversine(x.lat,x.lon,y.lat,y.lon) - (x.acc+y.acc)/2) into sp from public.gps_points x join public.gps_points y on y.session_id=x.session_id and y.t > x.t
        where x.session_id=r.session_id and x.t between r.started_at and r.ended_at and y.t between r.started_at and r.ended_at and x.acc between 0 and 150 and y.acc between 0 and 150;
      drp := greatest(drp, dz); dist := greatest(dist, coalesce(sp,0), drp*4); moving := dur;
      if dist/dur <= 33 then fl := array['approx']; end if;
    end if;
  end if;
  update public.runs set distance_m=dist, max_speed_ms=vmax, avg_speed_ms=case when moving>0 then dist/moving else 0 end, drop_m=drp, alt_start=h0, alt_end=h1,
    flags=fl, verified=(fl <@ array['approx']), verified_at=now() where id = p_run;
end $$;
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
-- Overland potrafi zapisywać co 5 sekund: prędkość maksymalna liczy się też z dwóch kolejnych odczytów. Lustrzane odbicie verifiedMaxSpeed.
create or replace function private.verify_run(p_run uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.runs; q record; n int := 0; has_anchor boolean := false;
  a_t float8; a_lat float8; a_lon float8; l_t float8; l_lat float8; l_lon float8; d float8; dist float8 := 0; dt float8;
  t1 float8; t2 float8; s1 float8; s2 float8; la1 float8; lo1 float8; ac1 float8; la2 float8; lo2 float8; ac2 float8; s float8; pos float8; v float8;
  vmax float8 := 0; moving float8 := 0; gaps float8 := 0; mocks int := 0; dop int := 0; h0 float8; h1 float8; fl text[] := '{}'; dur float8; drp float8;
  tot int; bad int; sure int; sp float8; dz float8; g1 float8;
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
    -- rzadki zapis (co 3–8 s): wystarczą dwa kolejne odczyty z prędkością z GPS
    if t1 is not null and q.t - t1 between 3 and 8 and greatest(ac1, q.acc) <= 20 and g1 >= 0 and q.spd >= 0 then
      v := least(g1, q.spd, (private.haversine(la1,lo1,q.lat,q.lon) + 0.5*least(ac1+q.acc,16))/(q.t-t1)*1.15);
      if v > vmax and v <= 50 then vmax := v; end if;
    end if;
    g1:=q.spd; t2:=t1; s2:=s1; la2:=la1; lo2:=lo1; ac2:=ac1; t1:=q.t; s1:=s; la1:=q.lat; lo1:=q.lon; ac1:=q.acc;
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
  -- Ślad zgrubny (telefon podawał pozycje z Wi-Fi i nadajników): zjazd potwierdza spadek wysokości, dystans jest dolnym oszacowaniem.
  -- Lustrzane odbicie coarseStats z src/core/coarse.ts. Prędkość nadal wyłącznie z dokładnych odczytów.
  select count(*), count(*) filter (where acc > 40), count(*) filter (where acc <= 20 and spd >= 0) into tot, bad, sure
    from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at;
  if not r.manual and tot >= 3 and bad >= 0.15*tot and sure < 0.5*dur and dur between 30 and 900 and mocks = 0 and not fl && array['too_fast','future'] then
    select max(a)-min(a) into dz from (select distinct on (floor(extract(epoch from t)/15)) alt a from public.gps_points
      where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 and acc > 0 order by floor(extract(epoch from t)/15), acc, t) z;
    if coalesce(dz,0) >= 50 then
      select max(private.haversine(x.lat,x.lon,y.lat,y.lon) - (x.acc+y.acc)/2) into sp from public.gps_points x join public.gps_points y on y.session_id=x.session_id and y.t > x.t
        where x.session_id=r.session_id and x.t between r.started_at and r.ended_at and y.t between r.started_at and r.ended_at and x.acc between 0 and 150 and y.acc between 0 and 150;
      drp := greatest(drp, dz); dist := greatest(dist, coalesce(sp,0), drp*4); moving := dur;
      if dist/dur <= 33 then fl := array['approx']; end if;
    end if;
  end if;
  update public.runs set distance_m=dist, max_speed_ms=vmax, avg_speed_ms=case when moving>0 then dist/moving else 0 end, drop_m=drp, alt_start=h0, alt_end=h1,
    flags=fl, verified=(fl <@ array['approx']), verified_at=now() where id = p_run;
end $$;
-- Słaby GPS: prawdziwe zjazdy wypadały jako „za szybkie”, bo dystans był dzielony tylko przez sekundy z sygnałem. Wysokość 0 to brak odczytu.
create or replace function private.verify_run(p_run uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.runs; q record; n int := 0; has_anchor boolean := false;
  a_t float8; a_lat float8; a_lon float8; l_t float8; l_lat float8; l_lon float8; d float8; dist float8 := 0; dt float8;
  t1 float8; t2 float8; s1 float8; s2 float8; la1 float8; lo1 float8; ac1 float8; la2 float8; lo2 float8; ac2 float8; s float8; pos float8; v float8;
  vmax float8 := 0; moving float8 := 0; gaps float8 := 0; mocks int := 0; dop int := 0; h0 float8; h1 float8; fl text[] := '{}'; dur float8; drp float8;
  tot int; bad int; sure int; sp float8; dz float8; g1 float8;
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
    -- rzadki zapis (co 3–8 s): wystarczą dwa kolejne odczyty z prędkością z GPS
    if t1 is not null and q.t - t1 between 3 and 8 and greatest(ac1, q.acc) <= 20 and g1 >= 0 and q.spd >= 0 then
      v := least(g1, q.spd, (private.haversine(la1,lo1,q.lat,q.lon) + 0.5*least(ac1+q.acc,16))/(q.t-t1)*1.15);
      if v > vmax and v <= 50 then vmax := v; end if;
    end if;
    g1:=q.spd; t2:=t1; s2:=s1; la2:=la1; lo2:=lo1; ac2:=ac1; t1:=q.t; s1:=s; la1:=q.lat; lo1:=q.lon; ac1:=q.acc;
    l_t:=q.t; l_lat:=q.lat; l_lon:=q.lon;
  end loop;
  if has_anchor and dist > 0 then d := private.haversine(a_lat,a_lon,l_lat,l_lon); if d < 8 then dist := dist + d; end if; end if;
  select percentile_cont(0.5) within group (order by alt) into h0 from (select alt from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 order by t limit 7) z;
  select percentile_cont(0.5) within group (order by alt) into h1 from (select alt from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 order by t desc limit 7) z;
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
  -- too_fast z dokładnych punktów nic tu nie znaczy: czas ruchu obejmuje tylko chwile z sygnałem. Liczy się dystans przez cały czas zjazdu.
  -- Ślad zgrubny (telefon podawał pozycje z Wi-Fi i nadajników): zjazd potwierdza spadek wysokości, dystans jest dolnym oszacowaniem.
  -- Lustrzane odbicie coarseStats z src/core/coarse.ts. Prędkość nadal wyłącznie z dokładnych odczytów.
  select count(*), count(*) filter (where acc > 40), count(*) filter (where acc <= 20 and spd >= 0) into tot, bad, sure
    from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at;
  if not r.manual and tot >= 3 and bad >= 0.15*tot and sure < 0.5*dur and dur between 30 and 900 and mocks = 0 and not fl && array['future'] then
    select max(a)-min(a) into dz from (select distinct on (floor(extract(epoch from t)/15)) alt a from public.gps_points
      where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 and acc > 0 order by floor(extract(epoch from t)/15), acc, t) z;
    if coalesce(dz,0) >= 50 then
      select max(private.haversine(x.lat,x.lon,y.lat,y.lon) - (x.acc+y.acc)/2) into sp from public.gps_points x join public.gps_points y on y.session_id=x.session_id and y.t > x.t
        where x.session_id=r.session_id and x.t between r.started_at and r.ended_at and y.t between r.started_at and r.ended_at and x.acc between 0 and 150 and y.acc between 0 and 150;
      drp := greatest(drp, dz); dist := greatest(dist, coalesce(sp,0), drp*4); moving := dur;
      if dist/dur <= 33 then fl := array['approx']; end if;
    end if;
  end if;
  update public.runs set distance_m=dist, max_speed_ms=vmax, avg_speed_ms=case when moving>0 then dist/moving else 0 end, drop_m=drp, alt_start=h0, alt_end=h1,
    flags=fl, verified=(fl <@ array['approx']), verified_at=now() where id = p_run;
end $$;
-- Prędkość maksymalna liczona wzdłuż stoku, a nie po mapie (tak jak Slopes i zegarki).
create or replace function private.verify_run(p_run uuid) returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.runs; q record; n int := 0; has_anchor boolean := false;
  a_t float8; a_lat float8; a_lon float8; l_t float8; l_lat float8; l_lon float8; d float8; dist float8 := 0; dt float8;
  t1 float8; t2 float8; s1 float8; s2 float8; la1 float8; lo1 float8; ac1 float8; la2 float8; lo2 float8; ac2 float8; s float8; pos float8; v float8;
  vmax float8 := 0; moving float8 := 0; gaps float8 := 0; mocks int := 0; dop int := 0; h0 float8; h1 float8; fl text[] := '{}'; dur float8; drp float8;
  tot int; bad int; sure int; sp float8; dz float8; g1 float8; vt float8; vz float8;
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
      if v > vmax and v <= 50 then vmax := v; vt := t1; end if;
    end if;
    -- rzadki zapis (co 3–8 s): wystarczą dwa kolejne odczyty z prędkością z GPS
    if t1 is not null and q.t - t1 between 3 and 8 and greatest(ac1, q.acc) <= 20 and g1 >= 0 and q.spd >= 0 then
      v := least(g1, q.spd, (private.haversine(la1,lo1,q.lat,q.lon) + 0.5*least(ac1+q.acc,16))/(q.t-t1)*1.15);
      if v > vmax and v <= 50 then vmax := v; vt := q.t; end if;
    end if;
    g1:=q.spd; t2:=t1; s2:=s1; la2:=la1; lo2:=lo1; ac2:=ac1; t1:=q.t; s1:=s; la1:=q.lat; lo1:=q.lon; ac1:=q.acc;
    l_t:=q.t; l_lat:=q.lat; l_lon:=q.lon;
  end loop;
  -- Prędkość wzdłuż stoku: pozycja mówi tylko, ile przejechano „po mapie”, więc dokładamy tempo zjeżdżania w dół z kilku sekund wokół maksimum.
  if vmax > 0 then
    select case when count(*) >= 3 and max(extract(epoch from t)) - min(extract(epoch from t)) >= 6 then -regr_slope(alt::float8, extract(epoch from t)::float8 - vt) end into vz
      from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at and abs(extract(epoch from t)::float8 - vt) <= 6.001 and acc between 0 and 20 and alt <> 0;
    vmax := least(50, sqrt(vmax*vmax + power(least(greatest(coalesce(vz,0),0), vmax*0.5), 2)));
  end if;
  if has_anchor and dist > 0 then d := private.haversine(a_lat,a_lon,l_lat,l_lon); if d < 8 then dist := dist + d; end if; end if;
  select percentile_cont(0.5) within group (order by alt) into h0 from (select alt from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 order by t limit 7) z;
  select percentile_cont(0.5) within group (order by alt) into h1 from (select alt from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 order by t desc limit 7) z;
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
  -- too_fast z dokładnych punktów nic tu nie znaczy: czas ruchu obejmuje tylko chwile z sygnałem. Liczy się dystans przez cały czas zjazdu.
  -- Ślad zgrubny (telefon podawał pozycje z Wi-Fi i nadajników): zjazd potwierdza spadek wysokości, dystans jest dolnym oszacowaniem.
  -- Lustrzane odbicie coarseStats z src/core/coarse.ts. Prędkość nadal wyłącznie z dokładnych odczytów.
  select count(*), count(*) filter (where acc > 40), count(*) filter (where acc <= 20 and spd >= 0) into tot, bad, sure
    from public.gps_points where session_id=r.session_id and t between r.started_at and r.ended_at;
  if not r.manual and tot >= 3 and bad >= 0.15*tot and sure < 0.5*dur and dur between 30 and 900 and mocks = 0 and not fl && array['future'] then
    select max(a)-min(a) into dz from (select distinct on (floor(extract(epoch from t)/15)) alt a from public.gps_points
      where session_id=r.session_id and t between r.started_at and r.ended_at and alt <> 0 and acc > 0 order by floor(extract(epoch from t)/15), acc, t) z;
    if coalesce(dz,0) >= 50 then
      select max(private.haversine(x.lat,x.lon,y.lat,y.lon) - (x.acc+y.acc)/2) into sp from public.gps_points x join public.gps_points y on y.session_id=x.session_id and y.t > x.t
        where x.session_id=r.session_id and x.t between r.started_at and r.ended_at and y.t between r.started_at and r.ended_at and x.acc between 0 and 150 and y.acc between 0 and 150;
      drp := greatest(drp, dz); dist := greatest(dist, coalesce(sp,0), drp*4); moving := dur;
      if dist/dur <= 33 then fl := array['approx']; end if;
    end if;
  end if;
  update public.runs set distance_m=dist, max_speed_ms=vmax, avg_speed_ms=case when moving>0 then dist/moving else 0 end, drop_m=drp, alt_start=h0, alt_end=h1,
    flags=fl, verified=(fl <@ array['approx']), verified_at=now() where id = p_run;
end $$;
commit;
