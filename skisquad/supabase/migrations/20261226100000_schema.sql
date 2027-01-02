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
