create table public.rpj_invoice_jobs (
  id uuid primary key default gen_random_uuid(),
  sale_key text not null unique, series text not null, category text not null,
  paid_at timestamptz not null, description text not null,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null, billing jsonb not null,
  tax_country text, vat_rate numeric(6,3), tax_note text, issuer_vat text,
  invoice_no text unique, issued_at timestamptz,
  delivery_started timestamptz, locked_until timestamptz, next_attempt timestamptz not null default now(),
  sent_at timestamptz, provider_message text, last_error text
);
create sequence public.rpj_invoice_sequence;
create table public.rpj_invoice_tax_rules (
  country text not null, customer_type text not null, category text not null,
  starts_on date not null, ends_before date, rate numeric(6,3) not null check (rate between 0 and 100),
  note text not null, issuer_vat text not null, primary key(country, customer_type, category, starts_on),
  check (country ~ '^[A-Z]{2}$' and customer_type in ('individual','business')),
  check (ends_before is null or ends_before>starts_on)
);
create table public.rpj_invoice_worker (
  singleton boolean primary key default true check(singleton),
  dispatch_key uuid not null default gen_random_uuid()
);
insert into public.rpj_invoice_worker default values;
alter table public.rpj_invoice_worker enable row level security;
alter table public.rpj_invoice_jobs enable row level security;
alter table public.rpj_invoice_tax_rules enable row level security;
revoke all on public.rpj_invoice_worker,public.rpj_invoice_jobs,public.rpj_invoice_tax_rules from public,anon,authenticated;
grant select on public.rpj_invoice_worker,public.rpj_invoice_tax_rules to service_role;
grant select,insert,update on public.rpj_invoice_jobs to service_role;
revoke all on sequence public.rpj_invoice_sequence from public,anon,authenticated;
grant usage on sequence public.rpj_invoice_sequence to service_role;

create function public.claim_rpj_invoice() returns setof public.rpj_invoice_jobs
language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  j public.rpj_invoice_jobs%rowtype;
  rule public.rpj_invoice_tax_rules%rowtype;
begin
  select * into j from public.rpj_invoice_jobs
    where sent_at is null and next_attempt<=now() and coalesce(locked_until,'-infinity')<=now()
      and (delivery_started is null or delivery_started>now()-interval '23 hours')
    order by next_attempt,id limit 1 for update skip locked;
  if not found then return; end if;
  if j.invoice_no is null then
    select * into rule from public.rpj_invoice_tax_rules r where r.country=j.billing->>'country'
      and r.customer_type=j.billing->>'customerType' and r.category=j.category
      and r.starts_on <= (j.paid_at at time zone 'UTC')::date and (r.ends_before is null or r.ends_before>(j.paid_at at time zone 'UTC')::date)
      order by starts_on desc limit 1;
    if not found or nullif(j.billing->>'name','') is null or nullif(j.billing->>'address','') is null
       or nullif(j.billing->>'email','') is null then
      update public.rpj_invoice_jobs set last_error='billing_or_tax_review_required',next_attempt=now()+interval '6 hours' where id=j.id;
      return;
    end if;
    update public.rpj_invoice_jobs set invoice_no=j.series||'-'||to_char(now() at time zone 'UTC','YYYY')||'-'||lpad(nextval('public.rpj_invoice_sequence')::text,10,'0'),
      issued_at=now(),issuer_vat=rule.issuer_vat,vat_rate=rule.rate,tax_note=rule.note,tax_country=rule.country where id=j.id;
  end if;
  return query update public.rpj_invoice_jobs set locked_until=now()+interval '3 minutes', delivery_started=coalesce(delivery_started,now())
    where id=j.id returning *;
end;
$$;
revoke all on function public.claim_rpj_invoice() from public,anon,authenticated;
grant execute on function public.claim_rpj_invoice() to service_role;

create table public.rpj_invoice_documents (
  job_id uuid primary key references public.rpj_invoice_jobs(id),
  download_token uuid not null unique default gen_random_uuid(), pdf_base64 text not null,
  created_at timestamptz not null default now()
);
alter table public.rpj_invoice_documents enable row level security;
revoke all on public.rpj_invoice_documents from public,anon,authenticated;
grant select,insert on public.rpj_invoice_documents to service_role;

create table public.spy_billing_details (
  gateway text not null check (gateway in ('mollie','plisio')), sale_reference text not null,
  details jsonb not null, primary key(gateway,sale_reference)
);
alter table public.spy_billing_details enable row level security;
revoke all on public.spy_billing_details from public,anon,authenticated;
grant select,insert on public.spy_billing_details to service_role;
create function public.reserve_spy_billing(p_gateway text,p_reference text,p_billing jsonb)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  insert into public.spy_billing_details values(p_gateway,p_reference,p_billing) on conflict do nothing;
  if not exists(select 1 from public.spy_billing_details where gateway=p_gateway and sale_reference=p_reference and details=p_billing) then
    raise exception 'Billing snapshot conflict';
  end if;
end;$$;
create function public.queue_spy_invoice() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare sale_gateway text; sale_ref text; total integer; fulfilled_at timestamptz;
begin
  if tg_table_name='mollie_orders' then
    if new.environment<>'live' or new.credited_at is null or old.credited_at is not null then return new;end if;
    sale_gateway='mollie';sale_ref=new.reference;total=new.amount_minor;fulfilled_at=new.credited_at;
  else
    if new.processed_at is null or old.processed_at is not null or new.status<>'completed' then return new;end if;
    sale_gateway='plisio';sale_ref=new.order_number;total=round(new.amount_eur*100)::integer;fulfilled_at=new.processed_at;
  end if;
  insert into public.rpj_invoice_jobs(sale_key,series,category,paid_at,description,amount_minor,currency,billing)
    select sale_gateway||':'||sale_ref,'SFA','digital',fulfilled_at,
      format('SPYWARE Forensic Analyzer · %s créditos de análisis forense (%s análisis)',new.credits,new.credits/98),
      total,'EUR',b.details from public.spy_billing_details b where b.gateway=sale_gateway and b.sale_reference=sale_ref
    on conflict(sale_key) do nothing;
  return new;
end;$$;
create trigger queue_spy_mollie_invoice after update of credited_at on public.mollie_orders for each row execute function public.queue_spy_invoice();
create trigger queue_spy_plisio_invoice after update of processed_at on public.plisio_invoices for each row execute function public.queue_spy_invoice();
create function public.complete_spy_plisio(p_reference text,p_id text)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare o public.plisio_invoices%rowtype;
begin
  select * into strict o from public.plisio_invoices where order_number=p_reference for update;
  if o.invoice_id is distinct from p_id then raise exception 'Payment reference mismatch'; end if;
  if o.processed_at is not null then return;end if;
  insert into public.credit_recharges(account_id,amount,stripe_session_id,source) values(o.account_id,o.credits,'plisio_'||p_reference,'plisio')
    on conflict(stripe_session_id) do nothing;
  if found then
    update public.accounts set credits=credits+o.credits where id=o.account_id;
    if not found then raise exception 'Account not found';end if;
  end if;
  update public.plisio_invoices set status='completed',processed_at=now() where id=o.id;
end;$$;
revoke all on function public.reserve_spy_billing(text,text,jsonb),public.queue_spy_invoice(),public.complete_spy_plisio(text,text) from public,anon,authenticated;
grant execute on function public.reserve_spy_billing(text,text,jsonb),public.queue_spy_invoice(),public.complete_spy_plisio(text,text) to service_role;
select cron.schedule('rpj-invoice-delivery','*/5 * * * *',$worker$
  select net.http_post(
    url:='https://ulcxuoxgqrztvtbdcyyq.supabase.co/functions/v1/rpj-invoice-delivery',
    headers:=jsonb_build_object('Content-Type','application/json','x-dispatch-key',(select dispatch_key::text from public.rpj_invoice_worker where singleton)),
    body:='{}'::jsonb,timeout_milliseconds:=45000
  ) where exists(select 1 from public.rpj_invoice_jobs where sent_at is null and next_attempt<=now() and coalesce(locked_until,'-infinity')<=now()
    and (delivery_started is null or delivery_started>now()-interval '23 hours'));
$worker$);
