import type { InvoiceBilling } from './invoice-billing';
import { z } from 'zod';
import { allowedOrigin, checkoutHref, DEV_ORIGIN, matchesPayment, opaqueReference, packFor, remotePaymentSchema, type MollieEnvironment } from './mollie-core';
import { purchaseTaxQuoteForCheckout } from './purchase-tax.server';

export function mollieKey(environment: MollieEnvironment): string | null {
  const key = process.env[environment === 'test' ? 'MOLLIE_SPYWARE_TEST_API_KEY' : 'MOLLIE_SPYWARE_LIVE_API_KEY'];
  // API keys are profile-bound; tokens for other auth schemes are not accepted.
  return key?.startsWith(`${environment}_`) ? key : null;
}
export async function mollieRequest(environment: MollieEnvironment, path: string, body?: object, idempotencyKey?: string): Promise<unknown> {
  const key = mollieKey(environment);
  if (!key) throw new Error('card_unavailable');
  if (body && !idempotencyKey) throw new Error('missing_idempotency');
  const response = await fetch(`https://api.mollie.com/v2/${path}`, {
    method: body ? 'POST' : 'GET', redirect: 'manual', signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    // No response bodies or headers: they can echo private provider input.
    console.error('[mollie] request failed', response.status);
    throw new Error('provider_unavailable');
  }
  return response.json();
}
export async function cardAvailability(userId: string, origin: string) {
  const selected = allowedOrigin(origin);
  if (!selected || !mollieKey(selected.environment)) return null;
  if (selected.environment === 'live' && process.env['MOLLIE_SPYWARE_TAX_READY'] !== 'true') return null;
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data: account, error } = await db.from('accounts').select('id').eq('id', userId).maybeSingle();
  if (error || !account) return null;
  if (selected.environment === 'test') {
    const { data: test, error: testError } = await db.from('payment_test_accounts').select('account_id').eq('account_id', userId).maybeSingle();
    if (testError || !test) return null;
  }
  return selected;
}
export async function startMollieCheckout(userId: string, credits: number, requestId: string, origin: string, billing: InvoiceBilling, quoteId: string) {
  const selected = await cardAvailability(userId, origin);
  if (!selected) return { error: 'card_unavailable' as const };
  const pack = packFor(credits);
  const quote = await purchaseTaxQuoteForCheckout(userId, quoteId, 'mollie', selected.environment, credits, billing);
  const profile = z.object({ id: z.string().regex(/^pfl_[a-zA-Z0-9]+$/) }).parse(await mollieRequest(selected.environment, 'profiles/me'));
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { error: reserveError } = await db.from('mollie_orders').upsert({
    account_id: userId, request_id: requestId, reference: opaqueReference(), environment: selected.environment, profile_id: profile.id,
    credits: pack.credits, amount_minor: pack.amountMinor, currency: 'EUR', return_origin: selected.origin,
    tax_quote_id: quote.id, tax_decision: quote.decision,
  }, { onConflict: 'account_id,environment,request_id', ignoreDuplicates: true });
  if (reserveError) throw new Error('order_persist_failed');
  const { data: order, error } = await db.from('mollie_orders').select('*').eq('account_id', userId).eq('environment', selected.environment).eq('request_id', requestId).single();
  if (error || !order || order.credits !== credits || order.profile_id !== profile.id
    || order.tax_quote_id !== quote.id || order.amount_minor !== quote.decision.totalMinor) throw new Error('request_mismatch');
  const {error: invoiceError}=await db.rpc('reserve_spy_billing',{p_gateway:'mollie',p_reference:order.reference,p_billing:billing});
  if(invoiceError) throw new Error('invoice_details_conflict');
  if (order.status !== 'creating' && order.status !== 'open' && order.status !== 'pending') return { error: 'payment_finished' as const };
  if (order.payment_id && order.checkout_url) return { checkout_url: order.checkout_url, reference: order.reference };
  // One immutable payload per persisted record. No account IDs, email, analyses, device data or credentials.
  const payment = remotePaymentSchema.parse(await mollieRequest(selected.environment, 'payments', {
    amount: { currency: 'EUR', value: (order.amount_minor / 100).toFixed(2) }, method: 'creditcard',
    description: 'SPYWARE — créditos', metadata: { reference: order.reference },
    redirectUrl: `${order.return_origin}/dashboard?checkout=mollie&ref=${order.reference}`,
    webhookUrl: `${order.environment === 'test' ? DEV_ORIGIN : 'https://spyware.rpjsoftware.com'}/api/public/payments/mollie-webhook?ref=${order.reference}`,
  }, `spyware-payment-${order.id}`));
  const href = checkoutHref(payment);
  if (!href || !matchesPayment({ ...order, payment_id: payment.id }, payment)) throw new Error('provider_mismatch');
  const { error: linkError } = await db.from('mollie_orders').update({ payment_id: payment.id, checkout_url: href, status: payment.status }).eq('id', order.id).is('payment_id', null);
  if (linkError) throw new Error('order_persist_failed');
  const { data: linked } = await db.from('mollie_orders').select('payment_id').eq('id', order.id).single();
  if (linked?.payment_id !== payment.id) throw new Error('payment_link_mismatch');
  return { checkout_url: href, reference: order.reference };
}

export async function handleMollieWebhook(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.startsWith('application/x-www-form-urlencoded')) return new Response('Bad request', { status: 400 });
  const raw = await request.text();
  if (raw.length > 1024) return new Response('Bad request', { status: 400 });
  const form = new URLSearchParams(raw);
  const paymentId = z.string().regex(/^tr_[a-zA-Z0-9]{1,64}$/).safeParse(form.get('id'));
  if (!paymentId.success || form.getAll('id').length !== 1) return new Response('Bad request', { status: 400 });
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const ref = new URL(request.url).searchParams.get('ref');
  const { data: order, error } = await db.from('mollie_orders').select('*').eq('payment_id', paymentId.data).maybeSingle();
  if (error) return new Response('Retry', { status: 503 });
  if (!order) {
    // Callback can arrive before the creation response is linked. Retry only known pending references.
    if (ref && /^spyfa_[a-f0-9]{32}$/.test(ref)) {
      const { data: pending } = await db.from('mollie_orders').select('id,payment_id').eq('reference', ref).maybeSingle();
      if (pending && !pending.payment_id) return new Response('Retry', { status: 503 });
    }
    return new Response('ok');
  }
  if (ref && ref !== order.reference) return new Response('Bad request', { status: 400 });
  if (order.environment !== 'test' && order.environment !== 'live') return new Response('Retry', { status: 503 });
  // The untrusted callback never selects credentials/profile/mode or payment data.
  // The API key is bound to the recorded profile; returned profileId/mode must also match.
  try {
    const parsed = remotePaymentSchema.safeParse(await mollieRequest(order.environment, `payments/${encodeURIComponent(paymentId.data)}`));
    if (!parsed.success || !matchesPayment(order, parsed.data)) return new Response('Payment mismatch', { status: 409 });
    const remote = parsed.data;
    const { error: creditError } = await db.rpc('mollie_apply_payment', {
      _order_id: order.id, _payment_id: remote.id, _reference: remote.metadata.reference, _environment: remote.mode,
      _profile_id: remote.profileId, _amount_minor: order.amount_minor, _currency: remote.amount.currency, _status: remote.status,
    });
    if (creditError) return new Response('Retry', { status: 503 });
    return new Response('ok');
  } catch { return new Response('Retry', { status: 503 }); }
}
