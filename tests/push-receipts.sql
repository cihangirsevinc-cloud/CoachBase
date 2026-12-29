begin;
create table public.test_receipt_users (id uuid primary key);
insert into public.test_receipt_users values('00000000-0000-4000-8000-000000000321');
create table public.push_test_limits(user_id uuid primary key references public.test_receipt_users on delete cascade,last_sent timestamptz not null);
alter table public.push_test_limits enable row level security;
insert into public.push_test_limits select id,now() from public.test_receipt_users;
-- RECEIPT MIGRATION
do $$
begin
 assert (select last_accepted_at is null and last_receipt is null from public.push_test_limits);
 begin
  update public.push_test_limits set last_receipt='BEEF0001';
  raise exception 'incomplete receipt allowed';
 exception when check_violation then null; end;
 update public.push_test_limits set last_receipt='BEEF0001',last_accepted_at=now();
 update public.push_test_limits set last_sent=now()+interval '2 minutes';
 assert (select last_receipt='BEEF0001' from public.push_test_limits);
 update public.push_test_limits set last_receipt='BEEF0002',last_accepted_at=now()+interval '2 minutes';
 assert (select count(*)=1 and max(last_receipt)='BEEF0002' from public.push_test_limits);
 delete from public.test_receipt_users;
 assert not exists(select 1 from public.push_test_limits);
end$$;
rollback;
