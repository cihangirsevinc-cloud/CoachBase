-- Disposable PostgreSQL only. This transaction never contacts the live project.
begin;
create role anon;
create role authenticated;
create schema auth;
create schema coach_private;
grant usage on schema auth, coach_private to authenticated;
create table auth.users(id uuid primary key);
create table teams(id uuid primary key,owner_id uuid not null);
create table team_members(team_id uuid references teams on delete cascade,
  user_id uuid references auth.users on delete cascade, role text, primary key(team_id,user_id));
create table players(id uuid primary key default gen_random_uuid(),team_id uuid not null references teams on delete cascade,
  account_id uuid references auth.users on delete set null,name text not null,
  shirt_number int,position text,archived boolean not null default false);
create function auth.uid() returns uuid language sql stable as $$
  select current_setting('fixture.uid')::uuid
$$;
create function coach_private.is_team_admin(t uuid) returns boolean language sql stable security definer set search_path='' as $$
  select current_setting('fixture.live')='yes' and exists(select from public.teams where id=t and owner_id=auth.uid())
$$;
create function coach_private.is_team_member(t uuid) returns boolean language sql stable security definer set search_path='' as $$
  select current_setting('fixture.live')='yes' and (coach_private.is_team_admin(t) or
    exists(select from public.team_members where team_id=t and user_id=auth.uid()))
$$;
create function coach_private.can_coach(t uuid) returns boolean language sql stable security definer set search_path='' as $$
  select current_setting('fixture.live')='yes' and (coach_private.is_team_admin(t) or
    exists(select from public.team_members where team_id=t and user_id=auth.uid() and role='coach'))
$$;
alter table players enable row level security;
alter table team_members enable row level security;
grant select,insert,update,delete on players to authenticated;
grant select on team_members to authenticated;
create policy member_read on team_members for select to authenticated using(coach_private.is_team_member(team_id));
create policy member_read on players for select to authenticated using(coach_private.is_team_member(team_id) and archived is not true);
create policy admin_write on players to authenticated using(coach_private.can_coach(team_id)) with check(coach_private.can_coach(team_id));

insert into auth.users select ('00000000-0000-4000-8000-00000000000'||i)::uuid from generate_series(1,5) i;
insert into teams values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002');
insert into team_members values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','coach'),
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','player'),
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004','player'),
 ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000005','player');
insert into players(team_id,account_id,name) values
 ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','A');
-- PLAYER LINK MIGRATION
set local role authenticated;
set local fixture.live='yes';
do $$
declare
  a uuid:='10000000-0000-4000-8000-000000000001';
  b uuid:='10000000-0000-4000-8000-000000000002';
  owner_a uuid:='00000000-0000-4000-8000-000000000001';
  coach uuid:='00000000-0000-4000-8000-000000000002';
  first_player uuid:='00000000-0000-4000-8000-000000000003';
  second_player uuid:='00000000-0000-4000-8000-000000000004';
  other_player uuid:='00000000-0000-4000-8000-000000000005';
begin
  perform set_config('fixture.uid',coach::text,true);
  assert not has_function_privilege('authenticated','coach_private.guard_player_account_link()','execute');
  assert (select count(*)=1 and bool_and(account_id=first_player) from players);
  insert into players(team_id,name) values(a,'B');
  update players set position='Abwehr',shirt_number=0,name='AA' where name='A';
  assert (select count(*)=1 from players where name='AA' and account_id=first_player and shirt_number=0);
  update players set archived=true where name='AA';
  update players set archived=false where name='AA';
  begin
    insert into players(team_id,account_id,name) values(a,second_player,'C');
    raise exception 'Co-trainer assigned account on creation';
  exception when insufficient_privilege then null; end;
  begin
    update players set account_id=second_player where name='B';
    raise exception 'Co-trainer linked account';
  exception when insufficient_privilege then null; end;
  begin
    update players set account_id=second_player where name='AA';
    raise exception 'Co-trainer reassigned account';
  exception when insufficient_privilege then null; end;
  begin
    update players set account_id=null where name='AA';
    raise exception 'Co-trainer unlinked account';
  exception when insufficient_privilege then null; end;
  begin
    delete from players where name='AA';
    raise exception 'Co-trainer deleted linked player';
  exception when insufficient_privilege then null; end;
  begin
    update players set team_id=b where name='AA';
    raise exception 'Linked record moved between teams';
  exception when insufficient_privilege then null; end;
  begin
    update players set id=gen_random_uuid() where name='AA';
    raise exception 'Profile identity changed';
  exception when insufficient_privilege then null; end;
  assert (select count(*)=1 from players where name='AA' and account_id=first_player and team_id=a);
  perform set_config('fixture.uid',first_player::text,true);
  update players set account_id=null where name='AA';
  assert not found;
  perform set_config('fixture.uid',owner_a::text,true);
  begin
    update players set account_id=other_player where name='B';
    raise exception 'Account outside this team accepted';
  exception when insufficient_privilege then null; end;
  begin
    update players set account_id=coach where name='B';
    raise exception 'Coach accepted as player';
  exception when insufficient_privilege then null; end;
  update players set account_id=null where name='AA';
  assert found;
  update players set account_id=first_player where name='AA';
  assert found;
  update players set account_id=second_player where name='B';
  assert found;
  insert into players(team_id,name) values(a,'Temporary');
  delete from players where name='Temporary';
  assert found;
  perform set_config('fixture.live','no',true);
  update players set account_id=null;
  assert not found;
end$$;
reset role;
delete from auth.users where id='00000000-0000-4000-8000-000000000003';
do $$begin
  assert (select count(*)=1 from players where name='AA' and account_id is null);
  assert (select count(*)=1 from players where name='B' and account_id is not null);
end$$;
delete from teams where id='10000000-0000-4000-8000-000000000001';
do $$begin assert not exists(select from players); end$$;
rollback;
