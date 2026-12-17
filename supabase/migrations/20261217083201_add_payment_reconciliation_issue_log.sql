create table if not exists public.payment_reconciliation_issues (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  order_id uuid references public.payment_orders(id) on delete set null,
  issue_code text not null,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution_notes text,
  constraint payment_reconciliation_issues_provider_event_key unique (provider, provider_event_id)
);
alter table public.payment_reconciliation_issues enable row level security;
revoke all on public.payment_reconciliation_issues from public, anon, authenticated;
grant select, insert, update on public.payment_reconciliation_issues to service_role;
create index if not exists idx_payment_reconciliation_issues_open
  on public.payment_reconciliation_issues(received_at desc)
  where resolved_at is null;
