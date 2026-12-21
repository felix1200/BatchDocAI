alter table public.document_jobs add column if not exists finalization_started_at timestamptz;

create or replace function public.acquire_document_job_finalization_lock(p_job_id uuid,p_user_id uuid)
returns text language plpgsql security definer set search_path=public as $$
declare v_job public.document_jobs%rowtype;
begin
 if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
 if p_user_id is null then raise exception 'user_required' using errcode='22023'; end if;
 select * into v_job from public.document_jobs where id=p_job_id and user_id=p_user_id for update;
 if not found then return 'not_found'; end if;
 if v_job.status <> 'uploaded' then return 'invalid_status'; end if;
 if v_job.deletion_started_at is not null then return 'deleting'; end if;
 if v_job.finalization_started_at is not null and v_job.finalization_started_at > now()-interval '10 minutes' then return 'already_finalizing'; end if;
 update public.document_jobs set finalization_started_at=now() where id=p_job_id and user_id=p_user_id;
 return 'acquired';
end; $$;

create or replace function public.release_document_job_finalization_lock(p_job_id uuid,p_user_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
 if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
 update public.document_jobs set finalization_started_at=null where id=p_job_id and user_id=p_user_id;
end; $$;

create or replace function public.acquire_document_job_deletion_lock(p_job_id uuid,p_user_id uuid,p_uploaded_only boolean default false)
returns text language plpgsql security definer set search_path=public as $$
declare v_job public.document_jobs%rowtype;
begin
 if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
 if p_user_id is null then raise exception 'user_required' using errcode='22023'; end if;
 select * into v_job from public.document_jobs where id=p_job_id and user_id=p_user_id for update;
 if not found then return 'not_found'; end if;
 if v_job.deletion_started_at is not null and v_job.deletion_started_at > now()-interval '10 minutes' then return 'already_deleting'; end if;
 if v_job.finalization_started_at is not null and v_job.finalization_started_at > now()-interval '10 minutes' then return 'finalization_active'; end if;
 if p_uploaded_only and v_job.status <> 'uploaded' then return 'invalid_status'; end if;
 if not p_uploaded_only and v_job.status in ('queued','processing') then return 'processing'; end if;
 if exists(select 1 from public.document_files f where f.job_id=p_job_id and f.user_id=p_user_id and f.ocr_processing_started_at > now()-interval '10 minutes') then return 'ocr_active'; end if;
 update public.document_jobs set deletion_started_at=now(),finalization_started_at=null where id=p_job_id and user_id=p_user_id;
 return 'acquired';
end; $$;

create or replace function public.acquire_document_file_ocr_lease(p_job_id uuid,p_file_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_job public.document_jobs%rowtype; v_updated_id uuid;
begin
 if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
 if p_user_id is null then raise exception 'user_required' using errcode='22023'; end if;
 select * into v_job from public.document_jobs where id=p_job_id and user_id=p_user_id for update;
 if not found or v_job.status <> 'uploaded' then return false; end if;
 if v_job.deletion_started_at is not null and v_job.deletion_started_at > now()-interval '10 minutes' then return false; end if;
 if v_job.finalization_started_at is not null and v_job.finalization_started_at > now()-interval '10 minutes' then return false; end if;
 if v_job.deletion_started_at is not null or v_job.finalization_started_at is not null then
   update public.document_jobs set deletion_started_at=null,finalization_started_at=null where id=p_job_id and user_id=p_user_id;
 end if;
 update public.document_files set ocr_processing_started_at=now() where id=p_file_id and job_id=p_job_id and user_id=p_user_id
 and (ocr_processing_started_at is null or ocr_processing_started_at < now()-interval '10 minutes') returning id into v_updated_id;
 return v_updated_id is not null;
end; $$;

create or replace function public.reserve_document_job_credits(p_job_id uuid,p_user_id uuid)
returns table(job_id uuid,job_status text,reserved integer,remaining_balance integer)
language plpgsql security definer set search_path=public as $$
declare
 v_job public.document_jobs%rowtype; v_balance integer; v_amount integer; v_paid_amount integer;
 v_free_pages integer; v_free_used integer; v_file_count integer; v_page_total integer; v_page_rows integer; v_ready_pages integer;
begin
 if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
 if p_user_id is null then raise exception 'user_required' using errcode='22023'; end if;
 select * into v_job from public.document_jobs where id=p_job_id and user_id=p_user_id for update;
 if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
 if v_job.deletion_started_at is not null then raise exception 'document_job_deletion_in_progress' using errcode='22023'; end if;
 if v_job.finalization_started_at is not null and v_job.finalization_started_at > now()-interval '10 minutes' then
   raise exception 'document_job_finalization_in_progress' using errcode='22023';
 end if;
 if v_job.status in ('queued','processing','completed','partially_completed') then
   select balance into v_balance from public.credit_accounts where user_id=p_user_id;
   return query select v_job.id,v_job.status,v_job.reserved_credits,coalesce(v_balance,0); return;
 end if;
 if v_job.status <> 'uploaded' then raise exception 'job_not_reservable' using errcode='22023'; end if;
 select count(*),coalesce(sum(page_count),0) into v_file_count,v_page_total from public.document_files
   where job_id=v_job.id and user_id=p_user_id and status='uploaded';
 select count(*),count(*) filter(where p.status='completed' and nullif(btrim(p.extracted_text),'') is not null)
   into v_page_rows,v_ready_pages from public.document_pages p join public.document_files f on f.id=p.file_id
   where f.job_id=v_job.id and f.user_id=p_user_id;
 if v_file_count<>v_job.total_files or v_page_total<>v_job.total_pages or v_page_rows<>v_job.total_pages
   or v_ready_pages<>v_job.total_pages or v_job.estimated_credits<>v_job.total_pages then
   raise exception 'text_extraction_incomplete_or_invalid' using errcode='22023';
 end if;
 select balance into v_balance from public.credit_accounts where user_id=p_user_id for update;
 if not found then raise exception 'credit_account_not_found' using errcode='P0002'; end if;
 select greatest(0,-coalesce(sum(amount),0))::integer into v_free_used from public.credit_ledger
   where user_id=p_user_id and event_type in ('free_trial_reservation','free_trial_refund');
 v_amount:=v_job.estimated_credits; v_free_pages:=least(v_amount,greatest(0,2-coalesce(v_free_used,0)));
 v_paid_amount:=v_amount-v_free_pages;
 if v_balance<v_paid_amount then raise exception 'insufficient_credits' using errcode='P0001'; end if;
 if v_paid_amount>0 then
   update public.credit_accounts set balance=balance-v_paid_amount,updated_at=now() where user_id=p_user_id returning balance into v_balance;
   insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
   values(p_user_id,'reservation',-v_paid_amount,v_balance,'document_job',v_job.id,'reserve:'||v_job.id::text,
     jsonb_build_object('pages',v_paid_amount,'billing_stage','ai_extraction'));
 end if;
 if v_free_pages>0 then
   insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
   values(p_user_id,'free_trial_reservation',-v_free_pages,v_balance,'document_job',v_job.id,'free-reserve:'||v_job.id::text,
     jsonb_build_object('free_page_allowance',2,'pages',v_free_pages));
 end if;
 update public.document_jobs set status='queued',reserved_credits=v_paid_amount,free_pages_reserved=v_free_pages,
   free_pages_charged=0,started_at=coalesce(started_at,now()) where id=v_job.id;
 update public.document_files set status='queued' where job_id=v_job.id and user_id=p_user_id;
 update public.document_pages p set ai_status='queued',ai_error_code=null,ai_processing_started_at=null,ai_processed_at=null
   from public.document_files f where p.file_id=f.id and f.job_id=v_job.id and f.user_id=p_user_id;
 return query select v_job.id,'queued'::text,v_paid_amount,v_balance;
end; $$;

revoke all on function public.acquire_document_job_finalization_lock(uuid,uuid) from public,anon,authenticated;
revoke all on function public.release_document_job_finalization_lock(uuid,uuid) from public,anon,authenticated;
grant execute on function public.acquire_document_job_finalization_lock(uuid,uuid) to service_role;
grant execute on function public.release_document_job_finalization_lock(uuid,uuid) to service_role;
revoke all on function public.acquire_document_job_deletion_lock(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.acquire_document_job_deletion_lock(uuid,uuid,boolean) to service_role;
revoke all on function public.acquire_document_file_ocr_lease(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.acquire_document_file_ocr_lease(uuid,uuid,uuid) to service_role;
revoke all on function public.reserve_document_job_credits(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_document_job_credits(uuid,uuid) to service_role;