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
