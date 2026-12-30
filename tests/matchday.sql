-- Disposable local PostgreSQL only.
begin;
do $$ begin if current_user<>'fixture' then raise exception 'not a fixture';end if; end $$;
create role authenticated;
create role anon;
create schema auth;
create schema coach_private;
grant usage on schema auth,coach_private to authenticated;
create function auth.uid() returns uuid stable language sql as $$ select current_setting('test.actor')::uuid $$;
create function coach_private.is_team_member(uuid) returns boolean stable language sql as $$ select $1='00000000-0000-0000-0000-000000000010' and right(auth.uid()::text,1) in ('1','2') $$;
create function coach_private.can_coach(uuid) returns boolean stable language sql as $$ select coach_private.is_team_member($1) and right(auth.uid()::text,1)='1' $$;
create table public.matches(id uuid primary key,team_id uuid,opponent text,starts_at timestamptz,goals_for int,goals_against int,unique(team_id,id));
create table public.events(id uuid primary key default gen_random_uuid(),team_id uuid,title text,kind text,starts_at timestamptz,location text,notes text,unique(team_id,id));
create table public.messages(team_id uuid,author_id uuid,body text);
create table public.players(team_id uuid,id uuid,account_id uuid,archived boolean default false);
create table public.event_responses(event_id uuid,user_id uuid,status text);
grant select,insert,update,delete on all tables in schema public to authenticated;
-- MODULE
set local role authenticated;
do $$
declare t uuid:='00000000-0000-0000-0000-000000000010';g uuid;e uuid;rev uuid;
  coach uuid:='00000000-0000-0000-0000-000000000001';player uuid:='00000000-0000-0000-0000-000000000002';
  props jsonb:='{"opponent":"FC Alpha","starts_at":"2030-02-21T10:00Z","venue":"away","location":"A"}';
  line jsonb:='{"formation":"4-3-3","squad":["00000000-0000-0000-0000-000000000003"],"positions":{"00000000-0000-0000-0000-000000000003":{"slot":0,"x":20,"y":30,"name":"Test"}},"instructions":"press"}';
begin
  perform set_config('test.actor',coach::text,true);
  insert into public.players(team_id,id,account_id) values(t,'00000000-0000-0000-0000-000000000003',player);
  g:=public.s2t_schedule(t,null,null,null,props);
  select event_id,revision into strict e,rev from public.s2t_matchdays where match_id=g;
  insert into public.event_responses values(e,player,'yes');
  assert (select answer from public.s2t_availability(t,g))='yes';
  begin perform public.s2t_schedule(t,null,null,null,props);raise exception 'duplicate';exception when unique_violation then null;end;
  props:=props||jsonb_build_object('starts_at','2030-02-21T12:00Z','previous_game',(select to_jsonb(a)-'team_id'-'starts_at' from public.matches a),
    'previous_event',(select to_jsonb(a)-'team_id'-'starts_at' from public.events a),'event_start',props->'starts_at','previous_start',props->'starts_at','goals_for',0,'goals_against',0);
  perform public.s2t_schedule(t,g,e,rev,props);
  assert (select count(*) from public.events where starts_at='2030-02-21T12:00Z')=1;
  assert (select answer from public.s2t_availability(t,g))='yes';
  select revision into strict rev from public.s2t_matchdays where match_id=g;
  rev:=public.s2t_save_sheet(t,g,rev,line,false,true);
  assert not exists(select from public.messages);
  perform set_config('test.actor',player::text,true);
  assert not exists(select from public.s2t_sheets);
  assert not exists(select from public.s2t_availability(t,g));
  begin perform public.s2t_save_sheet(t,g,rev,line,true,true);raise exception 'player write';exception when insufficient_privilege then null;end;
  perform set_config('test.actor',coach::text,true);
  begin perform public.s2t_save_sheet(t,g,gen_random_uuid(),line,true,true);raise exception 'unexpected';exception when raise_exception then if sqlerrm<>'stale_game' then raise;end if;end;
  rev:=public.s2t_save_sheet(t,g,rev,line,true,true);
  rev:=public.s2t_save_sheet(t,g,rev,line||'{"instructions":"secret"}',false,false);
  assert (select count(*) from public.messages)=1;
  perform set_config('test.actor',player::text,true);
  assert (select count(*) from public.s2t_sheets)=1;
  assert (select plan->>'instructions' from public.s2t_sheets)='press';
  perform set_config('test.actor','00000000-0000-0000-0000-000000000009',true);
  assert not exists(select from public.s2t_sheets);
  assert not exists(select from public.s2t_matchdays);
end $$;
rollback;