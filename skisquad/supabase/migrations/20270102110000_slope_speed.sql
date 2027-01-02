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
