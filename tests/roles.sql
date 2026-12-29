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
-- Player journey on a disposable instance. Match the reply policies reviewed 2026-12-29.
alter table events add column id int generated always as identity primary key;
alter table events add column kind text default 'training';
alter table events add column starts_at timestamptz default now()+interval '1 hour';
create table players(team_id int, account_id uuid, archived boolean);
create table event_responses(event_id int references events(id), user_id uuid, status text, primary key(event_id,user_id));
create table push_subscriptions(user_id uuid);
alter table players enable row level security;
alter table event_responses enable row level security;
alter table push_subscriptions enable row level security;
grant select, insert, update, delete on players,event_responses,push_subscriptions to authenticated;
create policy player_read on players for select to authenticated using(coach_private.is_team_member(team_id) and archived is not true);
create policy player_write on players to authenticated using(coach_private.can_coach(team_id)) with check(coach_private.can_coach(team_id));
create policy push_own on push_subscriptions to authenticated using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy require_live_session on push_subscriptions as restrictive to authenticated using(coach_private.has_live_session()) with check(coach_private.has_live_session());
create function coach_private.reply_window_open(event_kind text,starts_at timestamptz) returns boolean language sql as $$
  select event_kind='other' or starts_at>clock_timestamp()
$$;
create function coach_private.may_save_reply(target_event int,target_user uuid) returns boolean language sql security definer set search_path to '' as $$
  select exists (select 1 from public.events e where e.id=target_event and (
    (target_user=(select auth.uid()) and coach_private.is_team_member(e.team_id)
      and coach_private.reply_window_open(e.kind,e.starts_at))
    or (e.kind in ('training','match') and coach_private.is_team_admin(e.team_id)
      and exists(select 1 from public.players p join public.team_members m on m.team_id=p.team_id and m.user_id=p.account_id
        where p.team_id=e.team_id and p.account_id=target_user and p.archived is false))))
$$;
create policy read_calendar_reply on event_responses for select to authenticated using(
  exists(select 1 from events e where e.id=event_responses.event_id and
    (coach_private.is_team_admin(e.team_id) or (user_id=auth.uid() and coach_private.is_team_member(e.team_id)))));
create policy insert_calendar_reply on event_responses for insert to authenticated with check(coach_private.may_save_reply(event_id,user_id));
create policy update_calendar_reply on event_responses for update to authenticated
  using(coach_private.may_save_reply(event_id,user_id)) with check(coach_private.may_save_reply(event_id,user_id));
create policy delete_calendar_reply on event_responses for delete to authenticated
  using(user_id=auth.uid() and coach_private.may_save_reply(event_id,user_id));
set fixture.account='2';
insert into event_responses values(1,auth.uid(),'yes');
insert into push_subscriptions values(auth.uid());
set fixture.account='3';
set fixture.live='yes';
insert into players values(1,auth.uid(),false),(1,null,true),(2,null,false);
insert into push_subscriptions values(auth.uid());
insert into events(team_id,kind,starts_at) values(1,'match',now()+interval '1 hour'),(1,'training',now());
set local role authenticated;
do $$
declare v text; other_user uuid:='00000000-0000-4000-8000-000000000002';
begin
  assert (select count(*)=1 from players);
  assert (select count(*)=1 and bool_and(user_id=auth.uid()) from push_subscriptions);
  assert not exists(select from event_responses);
  foreach v in array array['yes','unknown','no'] loop
    insert into event_responses values(1,auth.uid(),v)
    on conflict (event_id,user_id) do update set status=excluded.status;
    assert (select count(*)=1 and bool_and(status=v) from event_responses);
  end loop;
  insert into event_responses values(3,auth.uid(),'yes');
  update event_responses set status='no' where user_id=other_user;
  assert not found;
  delete from event_responses where user_id=other_user;
  assert not found;
  update players set archived=true;
  assert not found;
  begin
    insert into event_responses values(3,other_user,'no');
    raise exception 'Third-party reply accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into event_responses values(2,auth.uid(),'yes');
    raise exception 'Wrong team reply accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into event_responses values(4,auth.uid(),'yes');
    raise exception 'Late reply accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('fixture.live','no',true);
  assert not exists(select from event_responses);
  assert not exists(select from push_subscriptions);
  assert not exists(select from players);
  perform set_config('fixture.live','yes',true);
  perform set_config('fixture.account','1',true);
  assert (select count(*)=3 from event_responses);
  assert (select count(*)=2 from event_responses where status='yes');
  assert (select count(*)=1 from players p join event_responses r on p.account_id=r.user_id where r.status='no' and not p.archived);
end$$;
reset role;
-- Assistant coach in one team, player in another, no role in a third.
-- Exercise the policy model on the runner only, without touching any live account.
savepoint assistant_coach;
set fixture.account='2';
set fixture.live='yes';
insert into team_members values(2,auth.uid(),'player');
insert into teams values(3,'00000000-0000-4000-8000-000000000004');
insert into events(team_id) values(3);
alter table team_members enable row level security;
grant select,update on team_members to authenticated;
create policy member_read on team_members for select to authenticated using(coach_private.is_team_member(team_id));
create policy member_admin on team_members to authenticated using(coach_private.is_team_admin(team_id)) with check(coach_private.is_team_admin(team_id));
create table attendance(team_id int);
insert into attendance values(1),(2);
alter table attendance enable row level security;
grant select on attendance to authenticated;
create policy attendance_owner on attendance for select to authenticated using(coach_private.is_team_admin(team_id));
do $$
declare tab text;
begin
  foreach tab in array array['training_plans','lineups','matches','match_player_stats','exercise_library'] loop
    execute format('create table %I(team_id int, label text)',tab);
    execute format('insert into %I values(1,''A''),(2,''B''),(3,''C'')',tab);
    execute format('alter table %I enable row level security',tab);
    execute format('grant select,insert,update on %I to authenticated',tab);
    execute format('create policy member_read on %I for select to authenticated using(coach_private.is_team_member(team_id))',tab);
    execute format('create policy coach_write on %I to authenticated using(coach_private.can_coach(team_id)) with check(coach_private.can_coach(team_id))',tab);
  end loop;
end $$;
set local role authenticated;
do $$
declare tab text; n int; results int;
begin
  assert coach_private.can_coach(1) and not coach_private.is_team_admin(1);
  assert not coach_private.can_coach(2) and coach_private.is_team_member(2);
  assert not coach_private.is_team_member(3);
  assert not exists(select from cash_entries);
  assert not exists(select from attendance);
  assert not exists(select from team_invites);
  assert not exists(select from events where team_id=3);
  assert (select count(*)=1 and bool_and(user_id=auth.uid()) from event_responses);
  update team_members set role='coach' where user_id=auth.uid() and team_id=2;
  assert not found;
  update event_responses set status='unknown' where user_id<>auth.uid();
  assert not found;
  foreach tab in array array['training_plans','lineups','matches','match_player_stats','exercise_library'] loop
    execute format('select count(*) from %I',tab) into n;
    assert n=2;
    execute format('insert into %I values(1,''added'')',tab);
    execute format('update %I set label=''changed'' where label<>''added''',tab);
    get diagnostics results=row_count;
    assert results=1;
    execute format('select count(*) from %I where team_id=2 and label=''B''',tab) into n;
    assert n=1;
    begin
      execute format('insert into %I values(2,''wrong team'')',tab);
      raise exception 'Player write allowed on %',tab;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
update team_members set role='player' where team_id=1 and user_id=auth.uid();
set local role authenticated;
do $$begin
  assert not coach_private.can_coach(1);
  assert (select count(*)=3 from training_plans);
  update training_plans set label='stale form' where team_id=1;
  assert not found;
  perform set_config('fixture.live','no',true);
  assert not exists(select from training_plans);
  assert not exists(select from team_members);
end $$;
reset role;
rollback to assistant_coach;
release savepoint assistant_coach;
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

-- Separate local transaction. Reproduce the team invite procedure and key constraints
-- reviewed 2026-12-29, with no external sessions or real membership records.
begin;
create role authenticated;
create schema auth;
create schema coach_private;
grant usage on schema auth,coach_private to authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select current_setting('fixture.account')::uuid
$$;
create function coach_private.has_live_session() returns boolean language sql stable as $$
  select current_setting('fixture.live')='yes'
$$;
create table team_members(team_id uuid,user_id uuid,role text check(role in ('player','coach')),primary key(team_id,user_id));
create table team_invites(token uuid primary key,team_id uuid,role text,expires_at timestamptz default now()+interval '2 days',used_at timestamptz);
create function coach_private.accept_team_invite(code uuid) returns uuid
language plpgsql security definer set search_path to '' as $$
declare inv public.team_invites%rowtype;
begin
  if auth.uid() is null or not coach_private.has_live_session() then raise exception 'Login required'; end if;
  select * into inv from public.team_invites where token=code and used_at is null and expires_at>now() for update;
  if not found then raise exception 'Einladung ungültig oder abgelaufen'; end if;
  insert into public.team_members(team_id,user_id,role) values(inv.team_id,auth.uid(),inv.role) on conflict do nothing;
  update public.team_invites set used_at=now() where token=code;
  return inv.team_id;
end $$;
create function public.accept_team_invite(code uuid) returns uuid language sql set search_path to '' as $$
  select coach_private.accept_team_invite(code)
$$;
insert into team_invites(token,team_id,role)
  select ('00000000-0000-4000-8000-00000000000'||n)::uuid,'00000000-0000-4000-8000-000000000099',case when n=2 then 'coach' else 'player' end
  from generate_series(1,3) n;
update team_invites set expires_at=now() where token='00000000-0000-4000-8000-000000000003';
set local role authenticated;
set local fixture.account='00000000-0000-4000-8000-000000000011';
set local fixture.live='no';
do $$
declare
  player_link uuid:='00000000-0000-4000-8000-000000000001';
  coach_link uuid:='00000000-0000-4000-8000-000000000002';
  expired_link uuid:='00000000-0000-4000-8000-000000000003';
  team uuid:='00000000-0000-4000-8000-000000000099';
begin
  begin
    perform public.accept_team_invite(player_link);
    raise exception 'Inactive session joined';
  exception when raise_exception then assert sqlerrm='Login required'; end;
  perform set_config('fixture.live','yes',true);
  assert public.accept_team_invite(player_link)=team;
  perform set_config('fixture.account','00000000-0000-4000-8000-000000000012',true);
  begin
    perform public.accept_team_invite(player_link);
    raise exception 'Token used twice';
  exception when raise_exception then assert sqlerrm='Einladung ungültig oder abgelaufen'; end;
  begin
    perform public.accept_team_invite(expired_link);
    raise exception 'Expired token accepted';
  exception when raise_exception then assert sqlerrm='Einladung ungültig oder abgelaufen'; end;
  assert public.accept_team_invite(coach_link)=team;
end $$;
reset role;
do $$begin
  assert (select count(*)=2 from team_members);
  assert (select count(*)=1 from team_members where user_id='00000000-0000-4000-8000-000000000011' and role='player');
  assert (select count(*)=1 from team_members where user_id='00000000-0000-4000-8000-000000000012' and role='coach');
  assert (select count(*)=2 from team_invites where used_at is not null);
  assert (select count(*)=1 from team_invites where used_at is null and expires_at=now());
end $$;
rollback;

-- Isolated snapshot of the scheduled push queries reviewed 2026-12-29.
-- No webhooks or network jobs are installed in this PostgreSQL instance.
begin;
create table teams(id uuid primary key, owner_id uuid);
create table team_members(team_id uuid,user_id uuid);
create table events(id uuid primary key,team_id uuid,kind text,starts_at timestamptz);
create table messages(id uuid primary key,team_id uuid,author_id uuid,created_at timestamptz);
create table push_subscriptions(
  id uuid primary key,user_id uuid,endpoint text,p256dh text,auth_secret text,
  messages_enabled boolean,messages_enabled_since timestamptz,training_enabled boolean,
  match_enabled boolean,reminder_minutes int);
create table push_event_deliveries(subscription_id uuid,event_id uuid,primary key(subscription_id,event_id));
create table push_message_deliveries(subscription_id uuid,message_id uuid,primary key(subscription_id,message_id));

CREATE OR REPLACE FUNCTION public.claim_due_push_events()
 RETURNS TABLE(subscription_id uuid, event_id uuid, endpoint text, p256dh text, auth_secret text, kind text)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  with due as (select s.id sid,e.id eid,s.endpoint,s.p256dh,s.auth_secret,e.kind from public.push_subscriptions s
  join public.events e on ((e.kind='training'
    and s.training_enabled) or (e.kind='match'
    and s.match_enabled))
  join public.teams t on t.id=e.team_id
  where e.starts_at>now()
    and e.starts_at-make_interval(mins=>s.reminder_minutes)<=now()
    and e.starts_at-make_interval(mins=>s.reminder_minutes)>now()-interval '10 minutes'
    and (t.owner_id=s.user_id or exists(select 1 from public.team_members m
  where m.team_id=t.id
    and m.user_id=s.user_id))
    and not exists(select 1 from public.push_event_deliveries d
  where d.subscription_id=s.id
    and d.event_id=e.id)
  order by e.starts_at limit 100),
  claimed as (insert into public.push_event_deliveries(subscription_id,event_id) select sid,eid from due on conflict do nothing returning subscription_id,event_id) select due.sid,due.eid,due.endpoint,due.p256dh,due.auth_secret,due.kind from due
  join claimed c on c.subscription_id=due.sid
    and c.event_id=due.eid
$function$;

CREATE OR REPLACE FUNCTION public.claim_due_push_messages()
 RETURNS TABLE(subscription_id uuid, event_id uuid, endpoint text, p256dh text, auth_secret text, kind text)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  with due as (select s.id sid,m.id mid,s.endpoint,s.p256dh,s.auth_secret from public.messages m
  join public.teams t on t.id=m.team_id
  join public.push_subscriptions s on s.messages_enabled
    and m.author_id is not null
    and s.user_id<>m.author_id
    and (s.user_id=t.owner_id or exists(select 1 from public.team_members tm
  where tm.team_id=t.id
    and tm.user_id=s.user_id))
  where m.created_at>=s.messages_enabled_since
    and m.created_at>now()-interval '10 minutes'
    and m.created_at<=now()
    and not exists(select 1 from public.push_message_deliveries d
  where d.subscription_id=s.id
    and d.message_id=m.id)
  order by m.created_at limit 100),
  claimed as (insert into public.push_message_deliveries(subscription_id,message_id) select sid,mid from due on conflict do nothing returning subscription_id,message_id) select due.sid,due.mid,due.endpoint,due.p256dh,due.auth_secret,'message'::text from due
  join claimed c on c.subscription_id=due.sid
    and c.message_id=due.mid
$function$;

CREATE OR REPLACE FUNCTION public.coachbase_push_allowed(sid uuid, target_id uuid, target_kind text)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  select exists(select 1 from public.push_subscriptions s
  join public.teams t on (t.owner_id=s.user_id or exists(select 1 from public.team_members tm
  where tm.team_id=t.id
    and tm.user_id=s.user_id))
  where s.id=sid
    and ((target_kind='message'
    and s.messages_enabled
    and exists(select 1 from public.messages m
  where m.id=target_id
    and m.team_id=t.id
    and m.author_id is not null
    and m.author_id<>s.user_id
    and m.created_at>=s.messages_enabled_since
    and m.created_at>now()-interval '10 minutes')) or (target_kind in ('training','match')
    and ((target_kind='training'
    and s.training_enabled) or (target_kind='match'
    and s.match_enabled))
    and exists(select 1 from public.events e
  where e.id=target_id
    and e.team_id=t.id
    and e.kind=target_kind
    and e.starts_at>now()
    and e.starts_at-make_interval(mins=>s.reminder_minutes)<=now()
    and e.starts_at-make_interval(mins=>s.reminder_minutes)>now()-interval '10 minutes'))))
$function$;

do $$
declare
  owner_id uuid:=gen_random_uuid();
  member_id uuid:=gen_random_uuid();
  outsider_id uuid:=gen_random_uuid();
  team uuid:=gen_random_uuid();
  device uuid:=gen_random_uuid();
  training uuid:=gen_random_uuid();
  game uuid:=gen_random_uuid();
  chat uuid:=gen_random_uuid();
  entry record;
begin
  insert into teams values(team,owner_id);
  insert into team_members values(team,member_id);
  insert into push_subscriptions values
    (device,member_id,'https://example.invalid/1','dummy','dummy',true,now()-interval '4 minutes',true,false,30),
    (gen_random_uuid(),outsider_id,'https://example.invalid/2','dummy','dummy',true,now()-interval '1 day',true,true,30);
  insert into events values
    (training,team,'training',now()+interval '30 minutes'),
    (game,team,'match',now()+interval '29 minutes'),
    (gen_random_uuid(),team,'training',now()+interval '31 minutes'),
    (gen_random_uuid(),team,'training',now()+interval '20 minutes'),
    (gen_random_uuid(),team,'training',now()-interval '1 hour');
  insert into messages values
    (chat,team,owner_id,now()),
    (gen_random_uuid(),team,member_id,now()),
    (gen_random_uuid(),team,null,now()),
    (gen_random_uuid(),team,owner_id,now()-interval '5 minutes'),
    (gen_random_uuid(),team,owner_id,now()+interval '1 minute');
  select * into strict entry from claim_due_push_events();
  assert entry.event_id=training and entry.subscription_id=device and entry.kind='training';
  assert not exists(select from claim_due_push_events());
  assert coachbase_push_allowed(device,training,'training');
  assert not coachbase_push_allowed(device,game,'match');
  update push_subscriptions set match_enabled=true where id=device;
  select * into strict entry from claim_due_push_events();
  assert entry.event_id=game and entry.subscription_id=device and entry.kind='match';
  assert coachbase_push_allowed(device,game,'match');
  select * into strict entry from claim_due_push_messages();
  assert entry.event_id=chat and entry.subscription_id=device and entry.kind='message';
  assert not exists(select from claim_due_push_messages());
  assert coachbase_push_allowed(device,chat,'message');
  update push_subscriptions set messages_enabled=false where id=device;
  assert not coachbase_push_allowed(device,chat,'message');
  delete from team_members where user_id=member_id;
  assert not coachbase_push_allowed(device,training,'training');
  assert not coachbase_push_allowed(device,game,'match');
  insert into push_subscriptions values
    (gen_random_uuid(),owner_id,'https://example.invalid/3','dummy','dummy',true,now()-interval '1 day',false,false,30);
  select * into strict entry from claim_due_push_messages();
  assert (select author_id=member_id from messages where id=entry.event_id);
end $$;
rollback;
