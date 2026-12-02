alter table public.rpj_invoice_jobs
  add column if not exists send_generation integer not null default 0,
  add column if not exists send_key text,
  add column if not exists accepted_at timestamptz,
  add column if not exists last_rotation_reason text;

create or replace function public.rpj_invoice_rotate_send_key(p_job uuid, p_expected integer, p_reason text)
returns table(new_generation integer, new_key text)
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  return query
    update public.rpj_invoice_jobs j
       set send_generation = j.send_generation + 1,
           send_key = 'rpj-invoice-' || j.id::text || '-g' || (j.send_generation + 1)::text,
           last_rotation_reason = left(p_reason, 64)
     where j.id = p_job and j.send_generation = p_expected
       and j.sent_at is null and j.accepted_at is null
    returning j.send_generation, j.send_key;
end;
$$;
revoke all on function public.rpj_invoice_rotate_send_key(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.rpj_invoice_rotate_send_key(uuid, integer, text) to service_role;