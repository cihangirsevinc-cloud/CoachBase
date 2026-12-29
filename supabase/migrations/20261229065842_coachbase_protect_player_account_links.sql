-- RLS still decides which profiles are visible and editable.
-- Protect the account relationship independently of ordinary roster fields.
create function coach_private.guard_player_account_link()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $guard$
declare
  target_team uuid;
begin
  if tg_op = 'UPDATE' then
    if (new.id, new.team_id, new.account_id) is not distinct from
       (old.id, old.team_id, old.account_id) then
      return new;
    end if;
  elsif tg_op = 'INSERT' and new.account_id is null then
    return new;
  elsif tg_op = 'DELETE' and old.account_id is null then
    return old;
  end if;

  -- Referential actions (auth.users SET NULL and teams CASCADE) run as
  -- the referencing table's owner. Preserve those and trusted maintenance.
  if current_user = 'service_role' or current_user = (
    select pg_catalog.pg_get_userbyid(c.relowner)
    from pg_catalog.pg_class c where c.oid = tg_relid
  ) then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and (new.id, new.team_id) is distinct from (old.id, old.team_id) then
    raise exception using errcode='42501', message='Spielerzuordnung ist geschützt.';
  end if;
  if tg_op = 'DELETE' then target_team := old.team_id;
  else target_team := new.team_id; end if;

  if coach_private.is_team_admin(target_team) is not true then
    raise exception using errcode='42501', message='Nur der Haupttrainer darf Spielerkonten zuordnen oder trennen.';
  end if;
  if tg_op = 'DELETE' then return old; end if;

  if new.account_id is not null and not exists (
    select 1 from public.team_members m
    where m.team_id = target_team and m.user_id = new.account_id and m.role = 'player'
  ) then
    raise exception using errcode='42501', message='Das Konto ist kein Spieler dieser Mannschaft.';
  end if;
  return new;
end;
$guard$;

revoke all on function coach_private.guard_player_account_link() from public, anon, authenticated;
create trigger coachbase_guard_player_account_link
before insert or update or delete on public.players
for each row execute function coach_private.guard_player_account_link();
