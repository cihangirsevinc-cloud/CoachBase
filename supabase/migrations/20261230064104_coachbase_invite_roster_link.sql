-- Store the coach's choice on the private invitation, not in the email link.
-- Keep the selected UUID even if an unlinked player is deleted. Never silently create a replacement.
alter table cb_mail.invites
  add column roster_id uuid,
  add column roster_name text,
  add column roster_position text,
  add column roster_number integer check(roster_number between 0 and 99);

create or replace function cb_mail.handle(actor uuid, sid uuid, op text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me text; addr text; tid uuid; label text; item cb_mail.invites; pid uuid;
  pname text; pos text; kit integer; selected_name text;
  picked text; locale text; target uuid; is_known boolean; rid uuid;
begin
  if current_setting('role',true) is distinct from 'service_role' then raise exception 'server only'; end if;
  select lower(u.email) into me from auth.users u join auth.sessions s on s.user_id=u.id
    where u.id=actor and s.id=sid and u.email_confirmed_at is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now()) and (s.not_after is null or s.not_after>now());
  if me is null then return '{"error":"auth"}'; end if;
  if op='inbox' then
    return jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object(
      'id',i.id,'team',t.name,'role',i.member_role,'expires',i.expires) order by i.attempted desc)
      from cb_mail.invites i join public.teams t on t.id=i.team_id and i.sender=t.owner_id
      where i.email=me and i.state='pending' and i.expires>now() and i.sender<>actor
      and not exists(select 1 from public.team_members m where m.team_id=i.team_id and m.user_id=actor)),'[]'::jsonb));
  end if;
  rid:=nullif(payload->>'id','')::uuid;
  if op='accept' then
    select team_id into tid from cb_mail.invites where id=rid and email=me;
    perform 1 from public.teams t where t.id=tid for update;
    select i.* into item from cb_mail.invites i join public.teams t on t.id=i.team_id and i.sender=t.owner_id
      where i.id=rid and i.email=me and i.state='pending' and i.expires>now() and i.sender<>actor for update of i;
    if not found then return '{"error":"expired"}'; end if;
    -- The team lock serializes acceptance and concurrent invitations for this team.
    if item.member_role='player' then
      if exists(select 1 from public.players where team_id=tid and account_id=actor)
        then return '{"error":"profileUnavailable"}'; end if;
      pid:=item.roster_id;
      if pid is not null then
        perform 1 from public.players p where p.id=pid and p.team_id=tid and not p.archived
          and p.account_id is null and p.name=item.roster_name for update;
        if not found then return '{"error":"profileUnavailable"}'; end if;
      elsif item.roster_name is null or exists(select 1 from public.players p where p.team_id=tid and
        lower(regexp_replace(btrim(p.name),'[[:space:]]+',' ','g'))=lower(item.roster_name)) then
        return '{"error":"profileUnavailable"}';
      end if;
    end if;
    insert into public.team_members(team_id,user_id,role) values(item.team_id,actor,item.member_role)
      on conflict do nothing;
    if not found then return '{"error":"member"}'; end if;
    if item.member_role='player' then
      if pid is null then
        insert into public.players(team_id,name,position,shirt_number,account_id)
          values(tid,item.roster_name,item.roster_position,item.roster_number,actor) returning id into pid;
      else
        update public.players set account_id=actor where team_id=tid and id=pid and account_id is null and not archived;
        if not found then raise exception 'profile has changed'; end if;
      end if;
    end if;
    update cb_mail.invites set state='accepted',changed=now(),roster_id=pid where id=rid;
    return jsonb_build_object('team_id',item.team_id);
  end if;
  tid:=(payload->>'team')::uuid;
  select name into label from public.teams where id=tid and owner_id=actor for share;
  if not found or not exists(select 1 from cb_mail.beta_senders where user_id=actor)
    then return '{"error":"denied"}'; end if;
  if op='list' then
    return jsonb_build_object('players',coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'number',p.shirt_number,'position',p.position)
        order by lower(p.name),p.shirt_number,p.id)
      from public.players p where p.team_id=tid and p.account_id is null and not p.archived
        and not exists(select 1 from cb_mail.invites r where r.team_id=tid and r.sender=actor
          and r.roster_id=p.id and ((r.state='pending' and r.expires>now()) or
            (r.state='sending' and r.attempted>now()-interval '2 minutes')))),'[]'::jsonb),
      'rows',coalesce((select jsonb_agg(jsonb_build_object(
       'player',i.roster_name,'id',i.id,'email',i.email,'role',i.member_role,'language',i.lang,'expires',i.expires,
       'status',case when i.state='pending' and i.expires<=now() then 'expired'
         when i.state='sending' and i.attempted<now()-interval '2 minutes' then 'failed' else i.state end)
      order by i.attempted desc) from cb_mail.invites i where i.sender=actor and i.team_id=tid),'[]'::jsonb));
  end if;
  if op='revoke' then
    update cb_mail.invites set state='revoked',changed=now()
      where id=rid and team_id=tid and sender=actor and state in ('pending','sending','failed');
    if not found then return '{"error":"expired"}'; end if;
    return '{"ok":true}';
  end if;
  if op='finish' then
    update cb_mail.invites set state=case when payload->>'ok'='true' then 'pending' else 'failed' end,changed=now()
      where id=rid and attempt=(payload->>'attempt')::uuid and sender=actor and team_id=tid and state='sending';
    if not found then return '{"error":"expired"}'; end if;
    return '{"ok":true}';
  end if;
  if op not in ('send','resend') or op is null then return '{"error":"invalid"}'; end if;
  perform 1 from cb_mail.beta_senders where user_id=actor for update;
  if op='resend' then
    select * into item from cb_mail.invites where team_id=tid and sender=actor and id=rid for update;
    if not found or item.state in ('accepted','revoked') then return '{"error":"expired"}'; end if;
    addr:=item.email; picked:=item.member_role; locale:=item.lang;
  else
    addr:=lower(btrim(payload->>'email')); picked:=payload->>'role'; locale:=payload->>'language';
    if addr is null or length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
       or coalesce(picked,'') not in ('player','coach') or coalesce(locale,'') not in ('de','en','tr')
       then return '{"error":"invalid"}'; end if;
    select * into item from cb_mail.invites where team_id=tid and sender=actor and email=addr for update;
    if found and item.state='pending' and item.expires>now() then return '{"error":"duplicate"}'; end if;
  end if;
  if item.state='sending' and item.attempted>now()-interval '2 minutes' then return '{"error":"busy"}'; end if;
  select id,email_confirmed_at is not null into target,is_known from auth.users where lower(email)=addr and deleted_at is null limit 1;
  if addr=me or exists(select 1 from public.team_members where team_id=tid and user_id=target)
     then return '{"error":"member"}'; end if;
  if picked='player' then
    if op='resend' then
      pid:=item.roster_id; pname:=item.roster_name; pos:=item.roster_position; kit:=item.roster_number;
    else
      pid:=(payload->'profile'->>'id')::uuid;
      if pid is null then
        if nullif(btrim(payload->'profile'->>'first'),'') is null or nullif(btrim(payload->'profile'->>'last'),'') is null
          then return '{"error":"profileMissing"}'; end if;
        pname:=btrim(regexp_replace((payload->'profile'->>'first')||' '||(payload->'profile'->>'last'),'[[:space:]]+',' ','g'));
        pos:=nullif(btrim(payload->'profile'->>'position'),'');
        if coalesce(payload->'profile'->>'number','') !~ '^([0-9]{1,2})?$' or length(pname)>121
          or length(pos)>48 or pname ~ '[[:cntrl:]]' or pos ~ '[[:cntrl:]]' then return '{"error":"profileMissing"}'; end if;
        kit:=nullif(payload->'profile'->>'number','')::integer;
      end if;
    end if;
    if pid is not null then
      select p.name into selected_name from public.players p where p.id=pid and p.team_id=tid
        and p.account_id is null and not p.archived for share;
      if not found or (op='resend' and pname is distinct from selected_name)
        then return '{"error":"profileUnavailable"}'; end if;
      pname:=selected_name;
    elsif pname is null then return '{"error":"profileMissing"}';
    elsif exists(select 1 from public.players p where p.team_id=tid
      and lower(regexp_replace(btrim(p.name),'[[:space:]]+',' ','g'))=lower(pname))
      then return '{"error":"profileExists"}';
    end if;
    if exists(select 1 from cb_mail.invites r where r.team_id=tid and r.sender=actor and r.email<>addr
      and ((r.state='pending' and r.expires>now()) or (r.state='sending' and r.attempted>now()-interval '2 minutes'))
      and (r.roster_id=pid or ((pid is null or r.roster_id is null) and lower(r.roster_name)=lower(pname))))
      then return '{"error":"profileBusy"}'; end if;
  end if;
  if (select count(*) from cb_mail.budget where sender=actor and sent>now()-interval '1 hour')>=20
    or exists(select 1 from cb_mail.budget where recipient=addr and sent>now()-interval '1 minute')
    or (select count(*) from cb_mail.budget where recipient=addr and sent>now()-interval '24 hours')>=5
    then return '{"error":"rate"}'; end if;
  insert into cb_mail.budget(sender,recipient) values(actor,addr);
  insert into cb_mail.invites(team_id,sender,email,member_role,lang,state,roster_id,roster_name,roster_position,roster_number)
    values(tid,actor,addr,picked,locale,'sending',pid,pname,pos,kit)
    on conflict(team_id,sender,email) do update set
      id=excluded.id,member_role=excluded.member_role,lang=excluded.lang,state='sending',attempt=excluded.attempt,
      roster_id=excluded.roster_id,roster_name=excluded.roster_name,roster_position=excluded.roster_position,roster_number=excluded.roster_number,
      changed=now(),attempted=now(),expires=excluded.expires returning * into item;
  return jsonb_build_object('id',item.id,'attempt',item.attempt,'email',addr,'role',picked,'language',locale,
     'name',label,'known',coalesce(is_known,false));
end $$;
