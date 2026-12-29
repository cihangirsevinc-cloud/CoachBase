-- Team chat and inbox fetch the most recent messages, including ties.
set local lock_timeout = '2s';
create index if not exists messages_team_created_id_idx
  on public.messages (team_id, created_at desc, id desc);
