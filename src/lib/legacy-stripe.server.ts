import { identifiedLegacySession } from './legacy-stripe-core';
import { createStripeClient, type StripeEnv } from './stripe.server';

export async function reconcileLegacyStripe(sessionId: string, environment: StripeEnv, ownerId?: string): Promise<boolean> {
  if (!/^cs_(?:test|live)_[a-zA-Z0-9]+$/.test(sessionId)) return false;
  const remote = await createStripeClient(environment).checkout.sessions.retrieve(sessionId);
  const session = identifiedLegacySession(remote, environment);
  if (!session || (ownerId && session.metadata.userId !== ownerId)) return false;
  const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
  const { data: owner, error: ownerError } = await db.from('accounts').select('id').eq('id', session.metadata.userId).maybeSingle();
  if (ownerError) throw new Error('retry');
  if (!owner) return false;
  const { error } = await db.from('legacy_stripe_orders').upsert({
    session_id: session.id, account_id: session.metadata.userId, environment, credits: Number(session.metadata.credits),
    amount_minor: session.amount_total, currency: session.currency, session_created: session.created,
  }, { onConflict: 'session_id', ignoreDuplicates: true });
  if (error) throw new Error('retry');
  const { data: stored } = await db.from('legacy_stripe_orders').select('*').eq('session_id', session.id).single();
  if (!stored || stored.account_id !== session.metadata.userId || stored.credits !== Number(session.metadata.credits) || stored.amount_minor !== session.amount_total || stored.environment !== environment || stored.currency !== session.currency) return false;
  const { error: reconcileError } = await db.rpc('legacy_stripe_apply', { _session_id: session.id });
  if (reconcileError) throw new Error('retry');
  return true;
}
