-- Additive only. No changes to existing rows, policies, triggers or account data.
set local lock_timeout = '3s';
create table public.s2t_matchdays (
  team_id uuid not null, match_id uuid primary key, event_id uuid unique,
  venue text not null default 'home' check (venue in ('home','away','neutral')),
  meeting_at timestamptz, meeting_place text check(length(meeting_place)<=300),
  revision uuid not null default gen_random_uuid(),
  unique(team_id,match_id),
  foreign key(team_id,match_id) references public.matches(team_id,id) on delete cascade,
  foreign key(team_id,event_id) references public.events(team_id,id) on delete set null (event_id)
);
create table public.s2t_sheets (
  team_id uuid not null, match_id uuid not null, published boolean not null,
  plan jsonb not null check(jsonb_typeof(plan)='object' and octet_length(plan::text)<=64000),
  saved_at timestamptz not null default now(),
  primary key(match_id,published),
  foreign key(team_id,match_id) references public.s2t_matchdays(team_id,match_id) on delete cascade
);
create index s2t_sheets_team on public.s2t_sheets(team_id,match_id);
alter table public.s2t_matchdays enable row level security;
alter table public.s2t_sheets enable row level security;
revoke all on public.s2t_matchdays,public.s2t_sheets from public,anon,authenticated;
grant select,insert,update on public.s2t_matchdays,public.s2t_sheets to authenticated;
create policy schedule_read on public.s2t_matchdays for select to authenticated using (coach_private.is_team_member(team_id));
create policy sheet_read on public.s2t_sheets for select to authenticated using (case when published then coach_private.is_team_member(team_id) else coach_private.can_coach(team_id) end);
create policy schedule_new on public.s2t_matchdays for insert to authenticated with check (coach_private.can_coach(team_id));
create policy schedule_edit on public.s2t_matchdays for update to authenticated using (coach_private.can_coach(team_id)) with check (coach_private.can_coach(team_id));
create policy sheet_new on public.s2t_sheets for insert to authenticated with check (coach_private.can_coach(team_id));
create policy sheet_edit on public.s2t_sheets for update to authenticated using (coach_private.can_coach(team_id)) with check (coach_private.can_coach(team_id));

-- A calendar entry and the statistics fixture are created or edited atomically.
create function public.s2t_schedule(p_team uuid,p_game uuid,p_event uuid,p_revision uuid,p_data jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  g uuid:=coalesce(p_game,gen_random_uuid()); e uuid:=p_event;
  opponent_name text:=btrim(p_data->>'opponent'); kick timestamptz:=(p_data->>'starts_at')::timestamptz;
  meeting timestamptz:=(p_data->>'meeting_at')::timestamptz;
  gf int:=(p_data->>'goals_for')::int; ga int:=(p_data->>'goals_against')::int;
  old_link public.s2t_matchdays; old_game public.matches; old_event public.events;
  event_title text:=coalesce(nullif(btrim(p_data->>'title'),''),'Spiel gegen '||opponent_name);
begin
  if not coalesce(coach_private.can_coach(p_team),false) then raise insufficient_privilege; end if;
  if nullif(opponent_name,'') is null or kick is null or not isfinite(kick) or meeting>kick
     or (gf is null)<>(ga is null) then raise exception 'invalid_game'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_team::text, 46));
  if p_game is not null then
    select * into strict old_game from public.matches where team_id=p_team and id=g for update;
    select * into old_link from public.s2t_matchdays where team_id=p_team and match_id=g for update;
    if p_revision is distinct from old_link.revision or (old_link.event_id is not null and e is distinct from old_link.event_id)
       or (p_data->'previous_game') is distinct from (to_jsonb(old_game)-'team_id'-'starts_at')
       or old_game.starts_at is distinct from (p_data->>'previous_start')::timestamptz then raise exception 'stale_game'; end if;
  end if;
  if exists(select from public.matches m where m.team_id=p_team and m.id<>g and m.starts_at=kick and lower(btrim(m.opponent))=lower(opponent_name)) then
    raise exception 'duplicate_game' using errcode='23505'; end if;
  if e is not null then
    select * into strict old_event from public.events where id=e and team_id=p_team and kind='match' for update;
    if old_event.starts_at is distinct from (p_data->>'event_start')::timestamptz
      or (p_data->'previous_event') is distinct from (to_jsonb(old_event)-'team_id'-'starts_at')
      or exists(select from public.s2t_matchdays where event_id=e and match_id<>g) then raise exception 'stale_event'; end if;
    update public.events set starts_at=kick,title=event_title,location=p_data->>'location',notes=p_data->>'notes' where id=e and team_id=p_team;
  else
    if exists(select from public.events where team_id=p_team and starts_at=kick and kind='match') then
      raise exception 'calendar_exists' using errcode='23505'; end if;
    insert into public.events(team_id,kind,starts_at,title,location,notes)
      values(p_team,'match',kick,event_title,p_data->>'location',p_data->>'notes') returning id into e;
  end if;
  if p_game is null then
    insert into public.matches(id,team_id,opponent,starts_at,goals_for,goals_against) values(g,p_team,opponent_name,kick,gf,ga);
  else
    update public.matches set opponent=opponent_name,starts_at=kick,goals_for=gf,goals_against=ga where team_id=p_team and id=g;
  end if;
  insert into public.s2t_matchdays(team_id,match_id,event_id,venue,meeting_at,meeting_place)
    values(p_team,g,e,coalesce(p_data->>'venue','home'),meeting,p_data->>'meeting_place')
    on conflict(match_id) do update set event_id=excluded.event_id,venue=excluded.venue,meeting_at=excluded.meeting_at,
      meeting_place=excluded.meeting_place,revision=gen_random_uuid();
  return g;
end $$;

-- Only a coach with a live session gets per-player availability for this fixture.
-- Do not return the underlying account identifiers or unrelated responses.
create function coach_private.s2t_availability(t uuid,g uuid) returns table(player_id uuid,answer text)
language sql stable security definer set search_path='' as $$
  select p.id,case when p.account_id is null then 'unlinked' else coalesce(r.status,'unknown') end
  from public.s2t_matchdays d join public.players p on p.team_id=d.team_id and not p.archived
  left join public.event_responses r on r.event_id=d.event_id and r.user_id=p.account_id
  where d.match_id=g and d.team_id=t and auth.uid() is not null and coach_private.can_coach(t)
$$;
create function public.s2t_availability(p_team uuid,p_game uuid) returns table(player_id uuid,answer text)
language sql stable security invoker set search_path='' as $$ select * from coach_private.s2t_availability(p_team,p_game) $$;

-- Lock the one matchday for conflict detection. Publishing is an explicit snapshot.
create function public.s2t_save_sheet(p_team uuid,p_game uuid,p_revision uuid,p_plan jsonb,p_publish boolean,p_notify boolean)
returns uuid language plpgsql security invoker set search_path='' as $$
declare next_revision uuid; roster uuid[]; item jsonb; slots int[]:='{}'; s int; rival text;
begin
  if not coalesce(coach_private.can_coach(p_team),false) then raise insufficient_privilege; end if;
  update public.s2t_matchdays set revision=gen_random_uuid() where team_id=p_team and match_id=p_game and revision=p_revision
    returning revision into next_revision;
  if not found then raise exception 'stale_game'; end if;
  if jsonb_typeof(p_plan->'squad') is distinct from 'array' or jsonb_typeof(p_plan->'positions') is distinct from 'object'
    or coalesce(p_plan->>'formation','') not in ('4-4-2','4-3-3','4-2-3-1','3-5-2')
    or length(p_plan->>'instructions')>3000 or length(p_plan->>'report')>3000 then raise exception 'invalid_plan'; end if;
  roster:=array(select value::uuid from jsonb_array_elements_text(p_plan->'squad'));
  if cardinality(roster)<>(select count(*) from public.players where team_id=p_team and not archived and id=any(roster))
    then raise exception 'roster_changed'; end if;
  for item in select value||jsonb_build_object('id',key) from jsonb_each(p_plan->'positions') loop
    s:=(item->>'slot')::int;
    if not ((item->>'id')::uuid=any(roster)) or s is null or s not between 0 and 10 or s=any(slots)
      or not coalesce((item->>'x')::numeric between 0 and 100 and (item->>'y')::numeric between 0 and 100,false)
      then raise exception 'invalid_position'; end if;
    slots:=array_append(slots,s);
  end loop;
  if p_publish and cardinality(slots)=0 then raise exception 'empty_lineup'; end if;
  insert into public.s2t_sheets(team_id,match_id,published,plan) values(p_team,p_game,false,p_plan)
    on conflict(match_id,published) do update set plan=excluded.plan,saved_at=now();
  if p_publish then
    insert into public.s2t_sheets(team_id,match_id,published,plan) values(p_team,p_game,true,p_plan)
      on conflict(match_id,published) do update set plan=excluded.plan,saved_at=now();
    if p_notify then
      select opponent into strict rival from public.matches where team_id=p_team and id=p_game;
      insert into public.messages(team_id,author_id,body) values(p_team,auth.uid(),
        '⚽ Aufstellung gegen '||left(rival,150)||' veröffentlicht. Mehr → Spieltage → Spieltag ansehen');
    end if;
  end if;
  return next_revision;
end $$;
revoke all on function public.s2t_schedule(uuid,uuid,uuid,uuid,jsonb),public.s2t_save_sheet(uuid,uuid,uuid,jsonb,boolean,boolean),
  public.s2t_availability(uuid,uuid),coach_private.s2t_availability(uuid,uuid) from public,anon;
grant execute on function public.s2t_schedule(uuid,uuid,uuid,uuid,jsonb),public.s2t_save_sheet(uuid,uuid,uuid,jsonb,boolean,boolean),
  public.s2t_availability(uuid,uuid),coach_private.s2t_availability(uuid,uuid) to authenticated;
