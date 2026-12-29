-- Disposable PostgreSQL only. Simulate the after-insert notification locally.
begin;
create table public.messages(
  id uuid primary key default gen_random_uuid(), team_id uuid not null,
  author_id uuid, body text not null, created_at timestamptz not null default now()
);
insert into public.messages(id,team_id,author_id,body,created_at)
select md5(i::text)::uuid,md5((i%10)::text)::uuid,gen_random_uuid(),
       'Test '||i, timestamptz '2026-01-01 00:00:00+00' + (i/30)*interval '1 second'
from generate_series(1,100000) i;
analyze public.messages;
create temporary table expected as
select id,created_at from public.messages where team_id=md5('1')::uuid
order by created_at desc,id desc limit 26;
-- CHAT INDEX MIGRATION
do $$
declare plan json; got uuid[]; wanted uuid[];
begin
  execute $q$explain (format json) select id,body,author_id,created_at
    from public.messages where team_id=md5('1')::uuid
    order by created_at desc,id desc limit 26$q$ into plan;
  assert plan::text like '%messages_team_created_id_idx%', plan::text;
  select array(select id from expected order by created_at desc,id desc) into wanted;
  select array(select id from public.messages where team_id=md5('1')::uuid
    order by created_at desc,id desc limit 26) into got;
  assert cardinality(got)=26 and got=wanted;
end$$;
create temp table notifications(id uuid);
create function record_chat_insert() returns trigger language plpgsql as $$
begin
  insert into notifications select id from inserted;
  return null;
end$$;
create trigger test_chat_push after insert on public.messages
  referencing new table as inserted for each statement execute function record_chat_insert();
do $$
declare team uuid:=gen_random_uuid(); sender uuid:=gen_random_uuid(); msg uuid;
begin
  for i in 1..160 loop
    msg:=gen_random_uuid();
    insert into public.messages(id,team_id,author_id,body) values(msg,team,sender,'Test');
    begin
      insert into public.messages(id,team_id,author_id,body) values(msg,team,sender,'Test');
      raise exception 'Retry created a duplicate';
    exception when unique_violation then
      assert exists(select 1 from public.messages where team_id=team and author_id=sender and id=msg and body='Test');
    end;
  end loop;
  assert (select count(*)=160 from public.messages where team_id=team);
  assert (select count(*)=160 and count(distinct id)=160 from notifications);
end$$;
rollback;
