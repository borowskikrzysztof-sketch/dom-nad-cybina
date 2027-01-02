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
