import { afterEach, describe, expect, it, vi } from 'vitest';
import { allowedOrigin, checkoutHref, creditsSchema, matchesPayment, opaqueReference, PACKS, packFor, remotePaymentSchema } from '@/lib/mollie-core';
import { mollieKey, mollieRequest } from '@/lib/mollie.server';
import { identifiedLegacySession, LEGACY_STRIPE_CUTOFF } from '@/lib/legacy-stripe-core';
import { createStripeClient } from '@/lib/stripe.server';
import { revolutRequest } from '@/lib/revolut.server';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const reference = 'spyfa_' + 'a'.repeat(32);
const remote = { id: 'tr_fixture', mode: 'test' as const, profileId: 'pfl_fixture', status: 'paid' as const, amount: { value: '98.00', currency: 'EUR' }, metadata: { reference }, _links: { checkout: { href: 'https://www.mollie.com/checkout/test' } } };
const stored = { payment_id: remote.id, reference, environment: 'test', profile_id: remote.profileId, amount_minor: 9800, currency: 'EUR' };
describe('Mollie payment rules', () => {
  it.each([[98,9800],[196,19600],[294,29400],[392,39200],[490,49000],[588,58800],[686,68600],[784,78400],[882,88200],[980,98000]])('pack %i preserves current EUR amount %i cents', (credits, amountMinor) => {
    expect(packFor(credits)).toEqual({ credits, amountMinor });
  });
  it('all and only ten 98-credit packs', () => {
    expect(PACKS).toHaveLength(10);
    for (const n of [0,97,99,100,1078,98.5,-98]) expect(creditsSchema.safeParse(n).success).toBe(false);
  });
  it('opaque reference has no account or analysis data', () => { expect(opaqueReference()).toMatch(/^spyfa_[a-f0-9]{32}$/); });
  it('server allowlist chooses environment, refuses lookalike and foreign origins', () => {
    expect(allowedOrigin('https://spyware.rpjsoftware.com')?.environment).toBe('live');
    expect(allowedOrigin('http://localhost:8080')?.environment).toBe('test');
    expect(allowedOrigin('https://id-preview--9a02aa66-84b2-4251-8832-d9d10e4c30cb.lovable.app')?.environment).toBe('test');
    for (const origin of ['https://intersofti.com','https://spyware.rpjsoftware.com.evil.com','https://spyware.rpjsoftware.com/path','http://spyware.rpjsoftware.com','https://evil.example']) expect(allowedOrigin(origin)).toBeNull();
  });
  it.each(['payment_id','reference','environment','profile_id','amount_minor','currency'] as const)('rejects mismatched %s', key => {
    const changed = { ...stored, [key]: key === 'amount_minor' ? 9900 : 'mismatch' };
    expect(matchesPayment(changed, remote)).toBe(false);
  });
  it('accepts only HTTPS hosted checkout, no credentials or hostile hosts', () => {
    expect(checkoutHref(remote)).toBe(remote._links.checkout.href);
    for (const href of ['https://mollie.com.evil.com','http://mollie.com','https://user:pass@mollie.com']) expect(checkoutHref({ ...remote, _links: { checkout: { href } } })).toBeNull();
  });
  it('unknown mode, status or non-two-decimal amounts fail validation', () => {
    expect(remotePaymentSchema.safeParse({ ...remote, mode: 'sandbox' }).success).toBe(false);
    expect(remotePaymentSchema.safeParse({ ...remote, status: 'completed' }).success).toBe(false);
    expect(remotePaymentSchema.safeParse({ ...remote, amount: { value: '98', currency: 'EUR' } }).success).toBe(false);
  });
  it('missing or wrong-environment keys disable cards without fallback', () => {
    vi.stubEnv('MOLLIE_SPYWARE_TEST_API_KEY', ''); vi.stubEnv('MOLLIE_SPYWARE_LIVE_API_KEY', 'test_fixture');
    expect(mollieKey('live')).toBeNull(); expect(mollieKey('test')).toBeNull();
  });
  it('POST requires stable idempotency and GET uses no request body', async () => {
    vi.stubEnv('MOLLIE_SPYWARE_TEST_API_KEY','test_fixture');
    const fetchMock = vi.fn(async () => Response.json(remote)); vi.stubGlobal('fetch',fetchMock);
    await expect(mollieRequest('test','payments', {})).rejects.toThrow('missing_idempotency');
    await mollieRequest('test','payments', { metadata: { reference } }, 'spyware-payment-fixed');
    expect(fetchMock).toHaveBeenCalledWith('https://api.mollie.com/v2/payments', expect.objectContaining({ method:'POST', headers: expect.objectContaining({ 'Idempotency-Key':'spyware-payment-fixed' }) }));
    await mollieRequest('test','payments/tr_fixture');
    expect(fetchMock).toHaveBeenLastCalledWith('https://api.mollie.com/v2/payments/tr_fixture',expect.objectContaining({method:'GET'}));
  });
});
describe('legacy provider regressions', () => {
  const session = { id: 'cs_live_fixture', created: LEGACY_STRIPE_CUTOFF - 100, livemode: true, mode: 'payment', status: 'complete', payment_status: 'paid', currency: 'eur', amount_total: 9800, return_url: 'https://spyware.rpjsoftware.com/dashboard?checkout=success', metadata: { userId:'00000000-0000-4000-a000-0000000098cc', credits:'98' } };
  it('identifies only paid old SPYWARE sessions, never INTERSOFTI or new sessions', () => {
    expect(identifiedLegacySession(session,'live')).not.toBeNull();
    for (const change of [{created:LEGACY_STRIPE_CUTOFF+1},{return_url:'https://www.intersofti.com/dashboard'},{payment_status:'unpaid'},{livemode:false}]) expect(identifiedLegacySession({...session,...change},'live')).toBeNull();
  });
  it('legacy clients reject new creation even when keys or flags exist', async () => {
    vi.stubEnv('STRIPE_LIVE_API_KEY','fixture'); vi.stubEnv('LOVABLE_API_KEY','fixture');
    const fetchMock = vi.fn(); vi.stubGlobal('fetch',fetchMock);
    await expect(createStripeClient('live').checkout.sessions.create({mode:'payment'})).rejects.toThrow();
    await expect(revolutRequest('sandbox','/orders',{method:'POST',body:{}})).rejects.toThrow('legacy_checkout_disabled');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
