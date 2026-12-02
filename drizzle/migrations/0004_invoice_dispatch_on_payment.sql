create or replace function public.rpj_invoice_wake() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  perform net.http_post(
    url:='https://ulcxuoxgqrztvtbdcyyq.supabase.co/functions/v1/rpj-invoice-delivery',
    headers:=jsonb_build_object('Content-Type','application/json','x-dispatch-key',(select dispatch_key::text from public.rpj_invoice_worker where singleton)),
    body:='{}'::jsonb, timeout_milliseconds:=45000);
  return new;
end;$$;
revoke all on function public.rpj_invoice_wake() from public,anon,authenticated;
create trigger rpj_invoice_wake_on_insert after insert on public.rpj_invoice_jobs for each row execute function public.rpj_invoice_wake();

-- Arms an hourly retry only while unsent jobs exist; disarms itself after the queue drains.
create or replace function public.rpj_invoice_retry_sync() returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare pending boolean;
begin
  select exists(select 1 from public.rpj_invoice_jobs where sent_at is null and (delivery_started is null or delivery_started>now()-interval '23 hours')) into pending;
  if pending and not exists(select 1 from cron.job where jobname='rpj-invoice-retry') then
    perform cron.schedule('rpj-invoice-retry','0 * * * *',$w$
      select net.http_post(url:='https://ulcxuoxgqrztvtbdcyyq.supabase.co/functions/v1/rpj-invoice-delivery',
        headers:=jsonb_build_object('Content-Type','application/json','x-dispatch-key',(select dispatch_key::text from public.rpj_invoice_worker where singleton)),
        body:='{}'::jsonb,timeout_milliseconds:=45000);
    $w$);
  elsif not pending and exists(select 1 from cron.job where jobname='rpj-invoice-retry') then
    perform cron.unschedule('rpj-invoice-retry');
  end if;
end;$$;
revoke all on function public.rpj_invoice_retry_sync() from public,anon,authenticated;
grant execute on function public.rpj_invoice_retry_sync() to service_role;