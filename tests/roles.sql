-- Standalone fixtures only. Minimal model of the team policies reviewed on 2026-12-28.
begin;
create role anon;
create role authenticated;
create schema auth;
create schema coach_private;
grant usage on schema auth,coach_private to authenticated;
create table auth.users(id uuid primary key);
insert into auth.users select ('00000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,4) n;
create function auth.uid() returns uuid language sql stable as $$
  select ('00000000-0000-4000-8000-00000000000'||current_setting('fixture.account'))::uuid
$$;
create function coach_private.has_live_session() returns boolean language sql stable as $$
  select current_setting('fixture.live')='yes'
$$;
create table teams(id int primary key,owner_id uuid);
create table team_members(team_id int,user_id uuid,role text);
create table cash_entries(team_id int);
create table team_invites(team_id int);
create table events(team_id int);
create table messages(team_id int,author_id uuid);
set fixture.account='1';
insert into teams values(1,auth.uid());
insert into messages values(1,auth.uid());
set fixture.account='2';
insert into team_members values(1,auth.uid(),'coach');
set fixture.account='3';
insert into team_members values(1,auth.uid(),'player');
set fixture.account='4';
insert into teams values(2,auth.uid());
insert into messages values(2,auth.uid());
insert into cash_entries values(1),(2);
insert into team_invites values(1),(2);
insert into events values(1),(2);
create function coach_private.is_team_admin(t int) returns boolean language sql security definer stable as $$
  select coach_private.has_live_session() and exists(select 1 from public.teams where id=t and owner_id=auth.uid())
$$;
create function coach_private.is_team_member(t int) returns boolean language sql security definer stable as $$
  select coach_private.has_live_session() and (coach_private.is_team_admin(t) or exists(select 1 from public.team_members where team_id=t and user_id=auth.uid()))
$$;
create function coach_private.can_coach(t int) returns boolean language sql security definer stable as $$
  select coach_private.has_live_session() and (coach_private.is_team_admin(t) or exists(select 1 from public.team_members where team_id=t and user_id=auth.uid() and role='coach'))
$$;
alter table cash_entries enable row level security;
alter table team_invites enable row level security;
alter table events enable row level security;
alter table messages enable row level security;
grant select,insert on cash_entries,team_invites,events,messages to authenticated;
create policy cash_owner on cash_entries to authenticated using(coach_private.is_team_admin(team_id)) with check(coach_private.is_team_admin(team_id));
create policy invite_owner on team_invites to authenticated using(coach_private.is_team_admin(team_id)) with check(coach_private.is_team_admin(team_id));
create policy member_read on events for select to authenticated using(coach_private.is_team_member(team_id));
create policy admin_write on events to authenticated using(coach_private.can_coach(team_id)) with check(coach_private.can_coach(team_id));
create policy message_read on messages for select to authenticated using(coach_private.is_team_member(team_id));
create policy message_send on messages for insert to authenticated with check(coach_private.is_team_member(team_id) and author_id=auth.uid());
-- FEEDBACK MIGRATION
set local role anon;
do $$begin
  assert not has_table_privilege('public.beta_feedback','select');
  assert not has_any_column_privilege('public.beta_feedback','insert');
end$$;
set local role authenticated;
set fixture.live='yes';
do $$
declare
  num int;
  own_team int;
  first_id uuid;
  sample text;
begin
  assert not has_column_privilege('beta_feedback','created_at','insert');
  assert not has_table_privilege('beta_feedback','update');
  assert not has_table_privilege('beta_feedback','delete');
  for num in 1..4 loop
    perform set_config('fixture.account',num::text,true);
    own_team:=case when num=4 then 2 else 1 end;
    if num=1 then first_id:=auth.uid(); end if;
    assert (select count(*)=1 and min(team_id)=own_team from messages);
    assert (select count(*)>0 and bool_and(team_id=own_team) from events);
    assert (select count(*) from cash_entries)=(case when num in (1,4) then 1 else 0 end);
    assert (select count(*) from team_invites)=(case when num in (1,4) then 1 else 0 end);
    begin
      insert into events values(own_team);
      assert num<>3;
    exception when insufficient_privilege then assert num=3; end;
    assert not exists(select from beta_feedback);
    if num=2 then
      begin
        insert into beta_feedback(user_id,request_id,category,body,language,app_version)
        values(first_id,gen_random_uuid(),'idea','Fictional report','en','0.9.34');
        raise exception 'Wrong account accepted';
      exception when insufficient_privilege then null; end;
    end if;
    foreach sample in array array['   a    ','test@example.invalid','https://example.invalid','token_hash=example',repeat('a',1501)] loop
      begin
        insert into beta_feedback(user_id,request_id,category,body,language,app_version)
        values(auth.uid(),gen_random_uuid(),'idea',sample,'en','0.9.34');
        raise exception 'Unexpected input accepted';
      exception when check_violation then null; end;
    end loop;
    insert into beta_feedback(user_id,request_id,category,body,language,app_version)
      values(auth.uid(),gen_random_uuid(),'idea','Beispieltext','de','0.9.34');
    assert (select count(*)=1 and bool_and(user_id=auth.uid()) from beta_feedback);
    begin
      insert into beta_feedback(user_id,request_id,category,body,language,app_version)
      values(auth.uid(),gen_random_uuid(),'bug','Beispieltext','de','0.9.34');
      raise exception 'Rate limit not applied';
    exception when unique_violation then null; end;
  end loop;
  perform set_config('fixture.live','no',true);
  assert not exists(select from beta_feedback);
  assert not exists(select from cash_entries);
  assert not exists(select from messages);
  begin
    insert into beta_feedback(user_id,request_id,category,body,language,app_version)
      values(auth.uid(),gen_random_uuid(),'bug','Beispieltext','de','0.9.34');
    raise exception 'Expired session accepted';
  exception when insufficient_privilege then null; end;
end$$;
reset role;
delete from auth.users where id=auth.uid();
do $$begin assert (select count(*)=3 from beta_feedback); end$$;
rollback;
