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
