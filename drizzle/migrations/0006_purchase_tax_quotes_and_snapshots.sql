alter table public.rpj_invoice_tax_rules
  add column environment text not null default 'live',
  add column jurisdiction text,
  add column treatment text,
  add column rate_basis_points integer,
  add column seller_registration_verified boolean not null default false;
update public.rpj_invoice_tax_rules set rate_basis_points=round(rate*100)::integer;
alter table public.rpj_invoice_tax_rules
  add constraint rpj_tax_rule_environment_check check(environment in ('test','live')),
  add constraint rpj_tax_rule_treatment_check check(treatment is null or treatment in ('domestic_standard','reverse_charge','out_of_scope','local_tax','exempt','zero_rated')),
  add constraint rpj_tax_rule_rate_bps_check check(rate_basis_points is null or rate_basis_points between 0 and 10000),
  add constraint rpj_tax_rule_jurisdiction_check check(jurisdiction is null or jurisdiction ~ '^[A-Z]{2}$');
alter table public.rpj_invoice_tax_rules drop constraint rpj_invoice_tax_rules_pkey;
alter table public.rpj_invoice_tax_rules add primary key(country,customer_type,category,starts_on,environment);

create table public.purchase_tax_quotes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  gateway text not null check(gateway in ('mollie','plisio')),
  environment text not null check(environment in ('test','live')),
  product_code text not null check(product_code='spyware_analysis_credits'),
  credits integer not null check(credits>0),
  billing_country text not null check(billing_country ~ '^[A-Z]{2}$'),
  customer_type text not null check(customer_type in ('individual','business')),
  decision jsonb not null,
  created_at timestamptz not null default now()
);
grant all on public.purchase_tax_quotes to service_role;
alter table public.purchase_tax_quotes enable row level security;
revoke all on public.purchase_tax_quotes from public,anon,authenticated;

alter table public.mollie_orders add column tax_quote_id uuid, add column tax_decision jsonb;
alter table public.plisio_invoices add column tax_quote_id uuid, add column tax_decision jsonb;
alter table public.rpj_invoice_jobs add column tax_decision jsonb;

insert into public.rpj_invoice_tax_rules
  (country,customer_type,category,starts_on,rate,note,issuer_vat,environment,jurisdiction,treatment,rate_basis_points,seller_registration_verified)
values
  ('IE','individual','digital','2026-01-01',23,'TEST · IVA doméstico irlandés incluido al 23 % / TEST · Irish domestic VAT included at 23%.','TEST-REGISTERED-IE','test','IE','domestic_standard',2300,true),
  ('IE','business','digital','2026-01-01',23,'TEST · IVA doméstico irlandés incluido al 23 % / TEST · Irish domestic VAT included at 23%.','TEST-REGISTERED-IE','test','IE','domestic_standard',2300,true);

create or replace function public.queue_spy_invoice() returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
declare sale_gateway text; sale_ref text; total integer; fulfilled_at timestamptz; tax_snapshot jsonb;
begin
  if tg_table_name='mollie_orders' then
    if new.environment<>'live' or new.credited_at is null or old.credited_at is not null then return new;end if;
    sale_gateway='mollie';sale_ref=new.reference;total=new.amount_minor;fulfilled_at=new.credited_at;tax_snapshot=new.tax_decision;
  else
    if new.processed_at is null or old.processed_at is not null or new.status<>'completed' then return new;end if;
    sale_gateway='plisio';sale_ref=new.order_number;total=round(new.amount_eur*100)::integer;fulfilled_at=new.processed_at;tax_snapshot=new.tax_decision;
  end if;
  insert into public.rpj_invoice_jobs(sale_key,series,category,paid_at,description,amount_minor,currency,billing,tax_decision)
    select sale_gateway||':'||sale_ref,'SFA','digital',fulfilled_at,
      format('SPYWARE Forensic Analyzer · %s créditos de análisis forense (%s análisis)',new.credits,new.credits/98),
      total,'EUR',b.details,tax_snapshot from public.spy_billing_details b where b.gateway=sale_gateway and b.sale_reference=sale_ref
    on conflict(sale_key) do nothing;
  return new;
end;$$;

create or replace function public.claim_rpj_invoice() returns setof public.rpj_invoice_jobs
language plpgsql security invoker set search_path=public,pg_temp as $$
declare j public.rpj_invoice_jobs%rowtype;
begin
  select * into j from public.rpj_invoice_jobs
    where sent_at is null and next_attempt<=now() and coalesce(locked_until,'-infinity')<=now()
      and (delivery_started is null or delivery_started>now()-interval '23 hours')
    order by next_attempt,id limit 1 for update skip locked;
  if not found then return; end if;
  if j.invoice_no is null then
    if j.tax_decision is null or j.tax_decision->>'status'<>'decided'
       or nullif(j.tax_decision->>'issuerVat','') is null
       or nullif(j.billing->>'name','') is null or nullif(j.billing->>'address','') is null
       or nullif(j.billing->>'email','') is null then
      update public.rpj_invoice_jobs set last_error='billing_or_tax_review_required',next_attempt=now()+interval '6 hours' where id=j.id;
      return;
    end if;
    update public.rpj_invoice_jobs set invoice_no=j.series||'-'||to_char(now() at time zone 'UTC','YYYY')||'-'||lpad(nextval('public.rpj_invoice_sequence')::text,10,'0'),
      issued_at=now(),issuer_vat=j.tax_decision->>'issuerVat',
      vat_rate=coalesce((j.tax_decision->>'rateBps')::numeric/100,0),
      tax_note=j.tax_decision->>'note',tax_country=j.tax_decision->>'jurisdiction' where id=j.id;
  end if;
  return query update public.rpj_invoice_jobs set locked_until=now()+interval '3 minutes', delivery_started=coalesce(delivery_started,now())
    where id=j.id returning *;
end;
$$;
revoke all on function public.claim_rpj_invoice() from public,anon,authenticated;
grant execute on function public.claim_rpj_invoice() to service_role;
comment on column public.mollie_orders.tax_decision is 'Immutable server tax quote snapshot; null on historical orders means invoice review, never inferred tax.';
comment on column public.plisio_invoices.tax_decision is 'Immutable server tax quote snapshot; null on historical orders means invoice review, never inferred tax.';
comment on column public.rpj_invoice_jobs.tax_decision is 'Tax decision fixed before payment; existing historical rows and documents are not rewritten.';