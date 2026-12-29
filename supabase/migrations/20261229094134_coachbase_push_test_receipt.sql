-- last_sent is the throttle reservation, not a delivery or acceptance timestamp.
-- Keep one receipt per account, under the existing restricted access and cascade.
alter table public.push_test_limits
  add column last_accepted_at timestamptz,
  add column last_receipt text,
  add constraint push_test_receipt_pair check (
    (last_accepted_at is null and last_receipt is null)
    or (last_accepted_at is not null and last_receipt is not null and last_receipt ~ '^[A-F0-9]{8}$')
  );
