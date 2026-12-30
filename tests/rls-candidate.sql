-- Review only, included by the isolated rollback test. Not a Supabase migration.
-- Preserve the permissive OR for SELECT (including coaches reading archived
-- players), and keep the original separate write predicates and role.
do $guard$
begin
  if current_user <> 'fixture' or current_setting('squad.fixture',true) is distinct from 'on' then
    raise exception 'Only run this in the isolated PostgreSQL fixture';
  end if;
end $guard$;
alter policy member_read on public.events
  using ((coach_private.is_team_member(team_id)) or (coach_private.can_coach(team_id)));
drop policy admin_write on public.events;
create policy admin_write_insert on public.events for insert to authenticated
  with check (coach_private.can_coach(team_id));
create policy admin_write_update on public.events for update to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy admin_write_delete on public.events for delete to authenticated
  using (coach_private.can_coach(team_id));

alter policy member_read on public.exercise_library
  using ((coach_private.is_team_member(team_id)) or (coach_private.can_coach(team_id)));
drop policy coach_write on public.exercise_library;
create policy coach_write_insert on public.exercise_library for insert to authenticated
  with check (coach_private.can_coach(team_id));
create policy coach_write_update on public.exercise_library for update to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy coach_write_delete on public.exercise_library for delete to authenticated
  using (coach_private.can_coach(team_id));

alter policy member_read on public.lineups
  using ((coach_private.is_team_member(team_id)) or (coach_private.can_coach(team_id)));
drop policy admin_write on public.lineups;
create policy admin_write_insert on public.lineups for insert to authenticated
  with check (coach_private.can_coach(team_id));
create policy admin_write_update on public.lineups for update to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy admin_write_delete on public.lineups for delete to authenticated
  using (coach_private.can_coach(team_id));

alter policy member_read on public.match_player_stats
  using ((coach_private.is_team_member(team_id)) or (coach_private.can_coach(team_id)));
drop policy coach_write on public.match_player_stats;
create policy coach_write_insert on public.match_player_stats for insert to authenticated
  with check (coach_private.can_coach(team_id));
create policy coach_write_update on public.match_player_stats for update to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy coach_write_delete on public.match_player_stats for delete to authenticated
  using (coach_private.can_coach(team_id));

alter policy member_read on public.matches
  using ((coach_private.is_team_member(team_id)) or (coach_private.can_coach(team_id)));
drop policy coach_write on public.matches;
create policy coach_write_insert on public.matches for insert to authenticated
  with check (coach_private.can_coach(team_id));
create policy coach_write_update on public.matches for update to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy coach_write_delete on public.matches for delete to authenticated
  using (coach_private.can_coach(team_id));

alter policy member_read on public.players
  using (((coach_private.is_team_member(team_id) AND (archived IS NOT TRUE))) or (coach_private.can_coach(team_id)));
drop policy admin_write on public.players;
create policy admin_write_insert on public.players for insert to authenticated
  with check (coach_private.can_coach(team_id));
create policy admin_write_update on public.players for update to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy admin_write_delete on public.players for delete to authenticated
  using (coach_private.can_coach(team_id));

alter policy member_read on public.team_members
  using ((coach_private.is_team_member(team_id)) or (coach_private.is_team_admin(team_id)));
drop policy member_admin on public.team_members;
create policy member_admin_insert on public.team_members for insert to authenticated
  with check (coach_private.is_team_admin(team_id));
create policy member_admin_update on public.team_members for update to authenticated
  using (coach_private.is_team_admin(team_id))
  with check (coach_private.is_team_admin(team_id));
create policy member_admin_delete on public.team_members for delete to authenticated
  using (coach_private.is_team_admin(team_id));

alter policy member_read on public.training_plans
  using ((coach_private.is_team_member(team_id)) or (coach_private.can_coach(team_id)));
drop policy admin_write on public.training_plans;
create policy admin_write_insert on public.training_plans for insert to authenticated
  with check (coach_private.can_coach(team_id));
create policy admin_write_update on public.training_plans for update to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy admin_write_delete on public.training_plans for delete to authenticated
  using (coach_private.can_coach(team_id));

-- Evaluate the principal once per statement. Keep live-session checks intact.
alter policy message_delete_own_or_owner on public.messages
  using ((((author_id = (select auth.uid())) AND coach_private.is_team_member(team_id)) OR coach_private.is_team_admin(team_id)));
alter policy message_edit_own on public.messages
  using (((author_id = (select auth.uid())) AND coach_private.is_team_member(team_id)))
  with check (((author_id = (select auth.uid())) AND coach_private.is_team_member(team_id)));
alter policy message_send on public.messages
  with check ((coach_private.is_team_member(team_id) AND (author_id = (select auth.uid()))));
alter policy team_create on public.teams
  with check ((owner_id = (select auth.uid())));
alter policy team_update on public.teams
  using ((owner_id = (select auth.uid())))
  with check ((owner_id = (select auth.uid())));
