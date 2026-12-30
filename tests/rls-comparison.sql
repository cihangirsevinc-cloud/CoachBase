-- Synthetic policy comparison in the disposable local cluster, prior to roles.sql.
-- No external connection, actual sessions, or customer data.
begin;
do $$ begin
  if current_user <> 'fixture' or current_database() <> 'postgres' then
    raise exception 'Only for the test cluster';
  end if;
end $$;
set local squad.fixture = 'on';
create role authenticated nologin;
create schema auth;
create schema coach_private;
grant usage on schema auth, coach_private to authenticated;

create function auth.uid() returns int stable language sql as
  $$ select current_setting('squad.actor')::int $$;
create function coach_private.has_live_session() returns boolean stable language sql as
  $$ select current_setting('squad.live')::boolean $$;
create function coach_private.is_team_member(int) returns boolean stable language sql as
  $$ select $1 in (10,11) and auth.uid() in (1,2,3) $$;
create function coach_private.can_coach(int) returns boolean stable language sql as
  $$ select $1 in (10,11) and auth.uid() in (1,2) $$;
create function coach_private.is_team_admin(int) returns boolean stable language sql as
  $$ select $1 in (10,11) and auth.uid()=1 $$;

do $$
declare rel text;
begin
  foreach rel in array array['events', 'exercise_library', 'lineups', 'match_player_stats', 'matches', 'messages', 'players', 'team_members', 'teams', 'training_plans'] loop
    execute format('create table public.%I (id int primary key, team_id int, owner_id int, author_id int, archived boolean, note int)',rel);
    execute format('insert into public.%I values (10,10,1,3,false,0),(11,10,1,2,true,0),(20,20,5,5,false,0)',rel);
    execute format('alter table public.%I enable row level security',rel);
    execute format('grant select,insert,update,delete on public.%I to authenticated',rel);
  end loop;
end $$;

create policy admin_write on public.events as PERMISSIVE for ALL to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy member_read on public.events as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));
create policy coach_write on public.exercise_library as PERMISSIVE for ALL to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy member_read on public.exercise_library as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));
create policy admin_write on public.lineups as PERMISSIVE for ALL to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy member_read on public.lineups as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));
create policy coach_write on public.match_player_stats as PERMISSIVE for ALL to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy member_read on public.match_player_stats as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));
create policy coach_write on public.matches as PERMISSIVE for ALL to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy member_read on public.matches as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));
create policy message_delete_own_or_owner on public.messages as PERMISSIVE for DELETE to authenticated
  using ((((author_id = auth.uid()) AND coach_private.is_team_member(team_id)) OR coach_private.is_team_admin(team_id)));
create policy message_edit_own on public.messages as PERMISSIVE for UPDATE to authenticated
  using (((author_id = auth.uid()) AND coach_private.is_team_member(team_id)))
  with check (((author_id = auth.uid()) AND coach_private.is_team_member(team_id)));
create policy message_read on public.messages as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));
create policy message_send on public.messages as PERMISSIVE for INSERT to authenticated
  with check ((coach_private.is_team_member(team_id) AND (author_id = auth.uid())));
create policy admin_write on public.players as PERMISSIVE for ALL to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy member_read on public.players as PERMISSIVE for SELECT to authenticated
  using ((coach_private.is_team_member(team_id) AND (archived IS NOT TRUE)));
create policy member_admin on public.team_members as PERMISSIVE for ALL to authenticated
  using (coach_private.is_team_admin(team_id))
  with check (coach_private.is_team_admin(team_id));
create policy member_read on public.team_members as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));
create policy require_live_session on public.teams as RESTRICTIVE for ALL to authenticated
  using (( SELECT coach_private.has_live_session() AS has_live_session))
  with check (( SELECT coach_private.has_live_session() AS has_live_session));
create policy team_create on public.teams as PERMISSIVE for INSERT to authenticated
  with check ((owner_id = auth.uid()));
create policy team_read on public.teams as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(id));
create policy team_update on public.teams as PERMISSIVE for UPDATE to authenticated
  using ((owner_id = auth.uid()))
  with check ((owner_id = auth.uid()));
create policy admin_write on public.training_plans as PERMISSIVE for ALL to authenticated
  using (coach_private.can_coach(team_id))
  with check (coach_private.can_coach(team_id));
create policy member_read on public.training_plans as PERMISSIVE for SELECT to authenticated
  using (coach_private.is_team_member(team_id));

-- A nested transaction rolls back each attempt, including successful writes.
create function public.probe(stmt text) returns text language plpgsql security invoker as $$
declare n integer;
begin
  execute stmt;
  get diagnostics n = row_count;
  raise sqlstate 'T0001';
exception
  when sqlstate 'T0001' then return n::text;
  when insufficient_privilege then return 'denied';
end $$;

create function public.snapshot() returns table(actor int, live boolean, rel text, op text, result text)
language plpgsql security invoker as $$
declare stmt text;
begin
  foreach actor in array array[1,2,3,4] loop
    perform set_config('squad.actor',actor::text,true);
    foreach live in array array[true,false] loop
      perform set_config('squad.live',live::text,true);
      foreach rel in array array['events', 'exercise_library', 'lineups', 'match_player_stats', 'matches', 'messages', 'players', 'team_members', 'teams', 'training_plans'] loop
        foreach stmt in array array[
          'select id from public.%I where id=10',
          'select id from public.%I where id=11',
          'select id from public.%I where id=20',
          'insert into public.%I values (30,10,auth.uid(),auth.uid(),false,0)',
          'insert into public.%I values (30,20,5,5,false,0)',
          'insert into public.%I values (30,10,5,5,false,0)',
          'update public.%I set note=1 where id=10',
          'update public.%I set note=1 where id=11',
          'update public.%I set note=1 where id=20',
          'update public.%I set owner_id=5, author_id=5, team_id=20 where id=10',
          'delete from public.%I where id=10',
          'delete from public.%I where id=11',
          'delete from public.%I where id=20'
        ] loop
          op := stmt;
          result := public.probe(format(stmt,rel));
          return next;
        end loop;
      end loop;
    end loop;
  end loop;
end $$;

set local role authenticated;
create temporary table baseline as select * from public.snapshot();
reset role;
-- REVIEW CANDIDATE
set local role authenticated;
create temporary table candidate as select * from public.snapshot();
reset role;

do $$ begin
  if (select count(*) from baseline) <> 1040 or
     (select count(distinct result) from baseline) < 3 then
    raise exception 'Fixture did not exercise allowed, invisible and rejected operations';
  end if;
  if exists ((table baseline except all table candidate) union all (table candidate except all table baseline)) then
    raise exception 'Access decisions changed';
  end if;
  if exists (select from pg_policies where schemaname='public' and permissive='PERMISSIVE'
             and cmd='ALL') then raise exception 'Combined write/read policy still present'; end if;
  if (select count(*) from pg_policies where schemaname='public' and
      (qual like '%SELECT auth.uid()%' or with_check like '%SELECT auth.uid()%')) <> 5 then
    raise exception 'Wrong count of uid subquery policies';
  end if;
end $$;
rollback;
