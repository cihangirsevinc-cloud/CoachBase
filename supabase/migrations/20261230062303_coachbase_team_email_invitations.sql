-- Email invitations are separate from transferable team links. Service-only entry point.
create schema cb_mail;
revoke all on schema cb_mail from public, anon, authenticated;
grant usage on schema cb_mail to service_role;
create table cb_mail.beta_senders (
  user_id uuid primary key references auth.users(id) on delete cascade
);
-- Keep the closed beta closed: joining or creating a team does not grant mail privileges.
insert into cb_mail.beta_senders select distinct owner_id from public.teams where name='FC CoachBase'
  and (select count(*) from public.teams where name='FC CoachBase')=1;
create table cb_mail.invites(
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  sender uuid not null references auth.users(id) on delete cascade,
  email text not null check(length(email) between 3 and 254 and email=lower(btrim(email))),
  member_role text not null check(member_role in ('coach','player')),
  lang text not null check(lang in ('de','en','tr')),
  attempted timestamptz not null default now(),
  expires timestamptz not null default now()+interval '7 days',
  state text not null check(state in ('sending','pending','accepted','revoked','failed')),
  attempt uuid not null default gen_random_uuid(),
  changed timestamptz not null default now(),
  unique(team_id,sender,email)
);
create index mail_inbox on cb_mail.invites(email) where state='pending';
create index mail_by_sender on cb_mail.invites(sender,attempted desc);
create table cb_mail.budget(
  sender uuid not null references auth.users(id) on delete cascade,
  recipient text not null, sent timestamptz not null default now()
);
create index mail_sender_rate on cb_mail.budget(sender,sent);
alter table cb_mail.beta_senders enable row level security;
alter table cb_mail.invites enable row level security;
alter table cb_mail.budget enable row level security;
revoke all on all tables in schema cb_mail from public, anon, authenticated;
create function cb_mail.handle(actor uuid, sid uuid, op text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me text; addr text; tid uuid; label text; item cb_mail.invites; job uuid;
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
    insert into public.team_members(team_id,user_id,role) values(item.team_id,actor,item.member_role)
      on conflict do nothing;
    if not found then return '{"error":"member"}'; end if;
    update cb_mail.invites set state='accepted',changed=now() where id=rid;
    return jsonb_build_object('team_id',item.team_id);
  end if;
  tid:=(payload->>'team')::uuid;
  select name into label from public.teams where id=tid and owner_id=actor for share;
  if not found or not exists(select 1 from cb_mail.beta_senders where user_id=actor)
    then return '{"error":"denied"}'; end if;
  if op='list' then
    return jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object(
       'id',i.id,'email',i.email,'role',i.member_role,'language',i.lang,'expires',i.expires,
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
  if (select count(*) from cb_mail.budget where sender=actor and sent>now()-interval '1 hour')>=20
    or exists(select 1 from cb_mail.budget where recipient=addr and sent>now()-interval '1 minute')
    or (select count(*) from cb_mail.budget where recipient=addr and sent>now()-interval '24 hours')>=5
    then return '{"error":"rate"}'; end if;
  insert into cb_mail.budget(sender,recipient) values(actor,addr);
  insert into cb_mail.invites(team_id,sender,email,member_role,lang,state) values(tid,actor,addr,picked,locale,'sending')
    on conflict(team_id,sender,email) do update set
      id=excluded.id,member_role=excluded.member_role,lang=excluded.lang,state='sending',attempt=excluded.attempt,
      changed=now(),attempted=now(),expires=excluded.expires returning * into item;
  return jsonb_build_object('id',item.id,'attempt',item.attempt,'email',addr,'role',picked,'language',locale,
     'name',label,'known',coalesce(is_known,false));
end $$;
revoke all on function cb_mail.handle(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function cb_mail.handle(uuid,uuid,text,jsonb) to service_role;
create function public.cb_mail_action(actor uuid,sid uuid,op text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select cb_mail.handle(actor,sid,op,payload) $$;
revoke all on function public.cb_mail_action(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.cb_mail_action(uuid,uuid,text,jsonb) to service_role;
select cron.schedule('cb-mail-retention','17 3 * * *',$job$
  delete from cb_mail.budget where sent<now()-interval '24 hours';
  delete from cb_mail.invites where greatest(changed,expires)<now()-interval '30 days';
$job$);
