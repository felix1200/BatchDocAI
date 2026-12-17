create index if not exists idx_document_files_user_id on public.document_files(user_id);
create index if not exists idx_document_processing_events_file_id on public.document_processing_events(file_id);
create index if not exists idx_document_processing_events_job_id on public.document_processing_events(job_id);
create index if not exists idx_payment_events_order_id on public.payment_events(order_id);
create index if not exists idx_payment_orders_user_id on public.payment_orders(user_id);
create index if not exists idx_payment_reconciliation_issues_order_id on public.payment_reconciliation_issues(order_id);
