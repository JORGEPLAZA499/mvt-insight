// Real database/SQL/RLS; every Mollie HTTP request is simulated. No provider charges.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { cardAvailability, handleMollieWebhook, startMollieCheckout } from '@/lib/mollie.server';
import { opaqueReference, type RemotePayment } from '@/lib/mollie-core';
import { createPurchaseTaxQuote } from '@/lib/purchase-tax.server';
const RUN = process.env['RUN_DB_TESTS'] === '1';
const realFetch = globalThis.fetch;
const remotes = new Map<string, RemotePayment>();
const idempotencies = new Map<string,string>();
const bodies = new Map<string,string>();
const testProfile = 'pfl_spywarefixture';
const origin = 'http://localhost:8080';
const billing = {email:'test@example.invalid',name:'Test',address:'Test',city:'Dublin',postal:'',country:'IE',customerType:'individual' as const,taxId:''};
const call = (id: string, ref?: string) => handleMollieWebhook(new Request(`https://example.test/api/public/payments/mollie-webhook${ref ? `?ref=${ref}` : ''}`, { method: 'POST', headers: { 'Content-Type':'application/x-www-form-urlencoded' }, body: new URLSearchParams({ id }) }));

describe.skipIf(!RUN)('Mollie real database integration / simulated provider', () => {
  let db: SupabaseClient<Database>;
  let owner: SupabaseClient<Database>;
  let other: SupabaseClient<Database>;
  let anonymous: SupabaseClient<Database>;
  let a = '';
  let b = '';
  const users: string[] = [];
  const prefix = `mollie-fixture-${crypto.randomUUID()}`;
  async function makeOrder(account = a, environment: 'test'|'live' = 'test', overrides: Partial<RemotePayment> = {}) {
    const id = `tr_${crypto.randomUUID().replaceAll('-','')}`;
    const ref = opaqueReference();
    const remote: RemotePayment = { id, mode:environment, profileId:testProfile, status:'paid', amount:{currency:'EUR',value:'98.00'}, metadata:{reference:ref}, ...overrides };
    remotes.set(id,remote);
    const { data, error } = await db.from('mollie_orders').insert({account_id:account,request_id:crypto.randomUUID(),reference:ref,environment,profile_id:testProfile,payment_id:id,credits:98,amount_minor:9800,currency:'EUR',status:'open'}).select('*').single();
    if(error || !data) throw new Error('fixture_insert_failed');
    return data;
  }
  async function testBalance(account = a) {
    const { data,error } = await db.from('mollie_sandbox_credits').select('credits').eq('account_id',account).maybeSingle();
    if(error) throw new Error('balance_failed'); return data?.credits ?? 0;
  }
  async function realBalance(account = a) {
    const { data,error } = await db.from('accounts').select('credits').eq('id',account).single();
    if(error || !data) throw new Error('balance_failed'); return data.credits;
  }
  beforeAll(async () => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server'); db = supabaseAdmin;
    const url = process.env['SUPABASE_URL'];
    const publicKey = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? process.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
    if(!url || !publicKey) throw new Error('missing_database_test_configuration');
    function client() {
      return createClient<Database>(url as string,publicKey as string,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{
        const h = new Headers(init?.headers);
        if(publicKey?.startsWith('sb_') && h.get('Authorization') === `Bearer ${publicKey}`) h.delete('Authorization');
        return realFetch(input,{...init,headers:h});
      }}});
    }
    owner=client(); other=client(); anonymous=client();
    for(const [i,c] of [owner,other].entries()) {
      const email=`${prefix}-${i}@example.invalid`;
      const password=`Fixture-${crypto.randomUUID()}-Aa9!`;
      const {data,error}=await db.auth.admin.createUser({email,password,email_confirm:true});
      if(error || !data.user) throw new Error('fixture_user_failed');
      users.push(data.user.id);
      const {error:signError}=await c.auth.signInWithPassword({email,password});
      if(signError) throw new Error('fixture_session_failed');
      const {error:accountError}=await db.from('accounts').upsert({id:data.user.id,user_code:`TEST-${crypto.randomUUID()}`,credits:0});
      if(accountError) throw new Error('fixture_account_failed');
    }
    const first=users[0]; const second=users[1];
    if(!first || !second) throw new Error('missing_fixture'); a=first;b=second;
    const {error}=await db.from('payment_test_accounts').insert({account_id:a,note:'Mollie synthetic integration fixture'});
    if(error) throw new Error('fixture_authorization_failed');
    vi.stubEnv('MOLLIE_SPYWARE_TEST_API_KEY','test_fixture');
    vi.stubEnv('MOLLIE_SPYWARE_LIVE_API_KEY','live_fixture');
    vi.stubEnv('MOLLIE_SPYWARE_TAX_READY','true');
    vi.stubGlobal('fetch', async (input: RequestInfo|URL, init?: RequestInit) => {
      const url=String(input instanceof Request ? input.url : input);
      if(url.startsWith('https://api.mollie.com/v2/')) {
        if(url.endsWith('/profiles/me')) return Response.json({id:testProfile});
        if(init?.method==='POST') {
          if(url!=='https://api.mollie.com/v2/payments') throw new Error('unexpected_provider_write');
          const key=new Headers(init.headers).get('Idempotency-Key');
          if(!key || typeof init.body!=='string') throw new Error('missing_stable_request');
          const previous=bodies.get(key); if(previous && previous!==init.body) throw new Error('unstable_payload');
          bodies.set(key,init.body);
          const body=JSON.parse(init.body) as {amount:RemotePayment['amount'];metadata:RemotePayment['metadata']};
          const id=idempotencies.get(key) ?? `tr_${crypto.randomUUID().replaceAll('-','')}`;
          idempotencies.set(key,id);
          const r: RemotePayment={id,profileId:testProfile,mode:'test',status:'open',amount:body.amount,metadata:body.metadata,_links:{checkout:{href:`https://www.mollie.com/checkout/${id}`}}};
          remotes.set(id,r); return Response.json(r);
        }
        const id=url.split('/').pop() ?? '';
        const r=remotes.get(id);
        return r ? Response.json(r) : new Response('Not found',{status:404});
      }
      if(url.includes('stripe.com') || url.includes('revolut.com') || url.includes('api.plisio.net')) throw new Error('unexpected_real_provider_call');
      return realFetch(input,init);
    });
  },60000);
  afterAll(async () => {
    vi.unstubAllGlobals();vi.unstubAllEnvs();
    if(!db || !users.length) return;
    // Remove only the synthetic fixtures created by this run, never real sales/accounts.
    await db.from('mollie_credit_ledger').delete().in('account_id',users);
    await db.from('mollie_orders').delete().in('account_id',users);
    await db.from('purchase_tax_quotes').delete().in('account_id',users);
    await db.from('mollie_sandbox_credits').delete().in('account_id',users);
    await db.from('credit_recharges').delete().in('account_id',users);
    await db.from('legacy_stripe_orders').delete().in('account_id',users);
    await db.from('payment_test_accounts').delete().in('account_id',users);
    await db.from('accounts').delete().in('id',users);
    for(const user of users) await db.auth.admin.deleteUser(user);
  },60000);
  it('server selects test only for authorized owners; no live fallback or foreign origin',async()=>{
    expect((await cardAvailability(a,origin))?.environment).toBe('test');
    expect(await cardAvailability(b,origin)).toBeNull();
    expect(await cardAvailability(a,'https://intersofti.com')).toBeNull();
    vi.stubEnv('MOLLIE_SPYWARE_LIVE_API_KEY','');
    expect(await cardAvailability(a,'https://spyware.rpjsoftware.com')).toBeNull();
    vi.stubEnv('MOLLIE_SPYWARE_LIVE_API_KEY','live_fixture');
    vi.stubEnv('MOLLIE_SPYWARE_TAX_READY','false');
    expect(await cardAvailability(a,'https://spyware.rpjsoftware.com')).toBeNull();
    vi.stubEnv('MOLLIE_SPYWARE_TAX_READY','true');
  });
  it('concurrent creation/retries reuse one record, opaque payload and idempotency key',async()=>{
    const requestId=crypto.randomUUID();
    const quote=await createPurchaseTaxQuote(a,'mollie','test',98,billing);
    expect(quote.decision).toMatchObject({status:'decided',environment:'test',jurisdiction:'IE',rateBps:2300,netMinor:7967,taxMinor:1833,totalMinor:9800});
    const results=await Promise.all(Array.from({length:4},()=>startMollieCheckout(a,98,requestId,origin,billing,quote.id)));
    const refs=results.map(r=>'reference' in r ? r.reference : null);
    expect(new Set(refs).size).toBe(1);expect(refs[0]).toMatch(/^spyfa_[a-f0-9]{32}$/);
    const {data:orders}=await db.from('mollie_orders').select('*').eq('account_id',a).eq('request_id',requestId);
    expect(orders).toHaveLength(1);
    const o=orders?.[0]; if(!o) throw new Error('missing_order');
    expect(o.tax_quote_id).toBe(quote.id);
    expect(o.tax_decision).toMatchObject({status:'decided',netMinor:7967,taxMinor:1833,totalMinor:9800,treatment:'domestic_standard'});
    const raw=bodies.get(`spyware-payment-${o.id}`); if(!raw) throw new Error('missing_payload');
    const payload=JSON.parse(raw) as Record<string,unknown>;
    expect(Object.keys(payload).sort()).toEqual(['amount','description','metadata','method','redirectUrl','webhookUrl']);
    expect(payload['amount']).toEqual({currency:'EUR',value:'98.00'});
    expect(payload['metadata']).toEqual({reference:o.reference});
    expect(raw.includes(a)).toBe(false);expect(raw.includes('/analysis')).toBe(false);expect(raw.includes('password')).toBe(false);
    expect(payload['redirectUrl']).toBe(`${origin}/dashboard?checkout=mollie&ref=${o.reference}`);
    const otherQuote=await createPurchaseTaxQuote(a,'mollie','test',196,billing);
    expect(await startMollieCheckout(a,196,requestId,origin,billing,otherQuote.id).catch(()=>null)).toBeNull();
  },60000);
  it('an unconfigured country stays in review and never changes the final charge',async()=>{
    const quote=await createPurchaseTaxQuote(a,'mollie','test',98,{...billing,country:'BR'});
    expect(quote.decision).toMatchObject({status:'review_required',reason:'no_configured_rule',netMinor:null,taxMinor:null,totalMinor:9800,treatment:'review_required'});
  });
  it('six concurrent webhooks and replays credit exactly 98 once; real balance unchanged',async()=>{
    const o=await makeOrder(); const before=await testBalance(); const real=await realBalance();
    expect((await Promise.all(Array.from({length:6},()=>call(o.payment_id ?? '',o.reference)))).every(r=>r.status===200)).toBe(true);
    expect((await call(o.payment_id ?? '')).status).toBe(200);
    expect(await testBalance()).toBe(before+98);expect(await realBalance()).toBe(real);
    const {data:ledger}=await db.from('mollie_credit_ledger').select('credits').eq('order_id',o.id);
    expect(ledger).toEqual([{credits:98}]);
    const r=remotes.get(o.payment_id ?? '');if(!r) throw new Error('missing_remote');r.status='canceled';
    await call(r.id);
    expect((await db.from('mollie_orders').select('status').eq('id',o.id).single()).data?.status).toBe('paid');
  },60000);
  it.each(['amount','currency','reference','profile','environment','id'])('mismatched %s never credits',async field=>{
    const o=await makeOrder(); const r=remotes.get(o.payment_id ?? '');if(!r) throw new Error('missing_remote');
    if(field==='amount') r.amount.value='99.00';
    if(field==='currency') r.amount.currency='USD';
    if(field==='reference') r.metadata.reference=opaqueReference();
    if(field==='profile') r.profileId='pfl_other';
    if(field==='environment') r.mode='live';
    if(field==='id') r.id='tr_other';
    const before=await testBalance();expect((await call(o.payment_id ?? '')).status).toBe(409);expect(await testBalance()).toBe(before);
    expect((await db.from('mollie_credit_ledger').select('id').eq('order_id',o.id)).data).toEqual([]);
  });
  it.each(['open','pending','authorized','canceled','expired','failed'] as const)('%s is not paid and never credits',async status=>{
    const o=await makeOrder(a,'test',{status}); const before=await testBalance();expect((await call(o.payment_id ?? '')).status).toBe(200);
    expect(await testBalance()).toBe(before);
    expect((await db.from('mollie_orders').select('status,credited_at').eq('id',o.id).single()).data).toEqual({status,credited_at:null});
  });
  it('cross-owner RLS and anonymous reads are denied; authenticated callers cannot invoke ledger',async()=>{
    const o=await makeOrder();
    expect((await owner.from('mollie_orders').select('id').eq('reference',o.reference)).data).toEqual([{id:o.id}]);
    expect((await other.from('mollie_orders').select('id').eq('reference',o.reference)).data).toEqual([]);
    const anon=await anonymous.from('mollie_orders').select('id').eq('id',o.id);expect(anon.data ?? []).toEqual([]);
    const rpc=await owner.rpc('mollie_apply_payment',{_order_id:o.id,_payment_id:o.payment_id ?? '',_reference:o.reference,_environment:'test',_profile_id:testProfile,_amount_minor:9800,_currency:'EUR',_status:'paid'});
    expect(rpc.error).not.toBeNull();
    expect((await other.from('mollie_sandbox_credits').select('account_id').eq('account_id',a)).data).toEqual([]);
  });
  it('sandbox refuses unauthorized account and live adds only to synthetic real balance transactionally',async()=>{
    const denied=await makeOrder(b);expect((await call(denied.payment_id ?? '')).status).toBe(503);expect(await testBalance(b)).toBe(0);
    const live=await makeOrder(a,'live');const before=await realBalance();expect((await call(live.payment_id ?? '')).status).toBe(200);
    await call(live.payment_id ?? '');expect(await realBalance()).toBe(before+98);
    expect((await db.from('credit_recharges').select('amount,source').eq('account_id',a).eq('provider_ref',live.reference)).data).toEqual([{amount:98,source:'mollie'}]);
  });
  it('unknown foreign payments ignored, invalid callbacks rejected, pending link asks retry',async()=>{
    const before=await testBalance();expect((await call('tr_foreign')).status).toBe(200);expect((await call('invalid')).status).toBe(400);
    const ref=opaqueReference();const {error}=await db.from('mollie_orders').insert({account_id:a,request_id:crypto.randomUUID(),reference:ref,environment:'test',profile_id:testProfile,credits:98,amount_minor:9800});
    expect(error).toBeNull();expect((await call('tr_pending',ref)).status).toBe(503);expect(await testBalance()).toBe(before);
  });
  it('SQL validates all persisted identity/amount fields independently and rolls back mismatch',async()=>{
    const o=await makeOrder();const before=await testBalance();
    for(const change of [{_environment:'live'},{_reference:opaqueReference()},{_profile_id:'pfl_other'},{_payment_id:'tr_other'},{_amount_minor:9900},{_currency:'USD'}]) {
      const {error}=await db.rpc('mollie_apply_payment',{_order_id:o.id,_payment_id:o.payment_id ?? '',_reference:o.reference,_environment:'test',_profile_id:testProfile,_amount_minor:9800,_currency:'EUR',_status:'paid',...change});
      expect(error).not.toBeNull();
    }
    expect(await testBalance()).toBe(before);
  });
  it('historical Stripe ledger is atomic and idempotent for identified fixture session',async()=>{
    const session=`cs_live_fixture${crypto.randomUUID().replaceAll('-','')}`;
    const {error}=await db.from('legacy_stripe_orders').insert({session_id:session,account_id:b,environment:'live',credits:98,amount_minor:9800,currency:'eur',session_created:1700000000});expect(error).toBeNull();
    const before=await realBalance(b);
    const results=await Promise.all(Array.from({length:6},()=>db.rpc('legacy_stripe_apply',{_session_id:session})));
    expect(results.every(r=>!r.error)).toBe(true);expect(await realBalance(b)).toBe(before+98);
    expect((await db.from('credit_recharges').select('amount').eq('stripe_session_id',session)).data).toEqual([{amount:98}]);
  });
});
