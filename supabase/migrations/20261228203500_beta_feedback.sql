-- New table only. Keep feedback separate from team records and chat notifications.
create table public.beta_feedback (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  category text not null check (category in ('bug','idea','other')),
  body text not null check (
    char_length(body) between 5 and 1500 and
    char_length(regexp_replace(body,'[[:space:]]','','g')) >= 5 and
    body !~* '(https?://|www[.]|[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+|(token_hash|access_token|refresh_token|invite|password|passwort|şifre)[[:space:]]*[:=])'
  ),
  language text not null check (language in ('de','en','tr')),
  app_version text not null check (app_version ~ '^[0-9]{1,4}[.][0-9]{1,4}[.][0-9]{1,4}$'),
  primary key (user_id,request_id)
);
-- Limit each account to one report per UTC calendar minute, including parallel requests.
create unique index beta_feedback_minute on public.beta_feedback
  (user_id, date_trunc('minute', created_at at time zone 'UTC'));
alter table public.beta_feedback enable row level security;
revoke all on public.beta_feedback from public, anon, authenticated;
grant select, insert(user_id,request_id,category,body,language,app_version)
  on public.beta_feedback to authenticated;
create policy feedback_submit on public.beta_feedback for insert to authenticated
  with check ((select coach_private.has_live_session()) and user_id = (select auth.uid()));
create policy feedback_export_own on public.beta_feedback for select to authenticated
  using ((select coach_private.has_live_session()) and user_id = (select auth.uid()));
