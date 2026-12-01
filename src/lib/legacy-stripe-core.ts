import { z } from 'zod';
import { LIVE_ORIGINS, allowedOrigin } from './mollie-core';
// Deployment cutover boundary: no new legacy sessions are eligible.
export const LEGACY_STRIPE_CUTOFF = Date.UTC(2026, 11, 1, 22, 38, 0) / 1000;
export const legacySessionSchema = z.object({
  id: z.string().regex(/^cs_(?:test|live)_[a-zA-Z0-9]+$/), created: z.number().int().positive().max(LEGACY_STRIPE_CUTOFF),
  livemode: z.boolean(), mode: z.literal('payment'), status: z.literal('complete'), payment_status: z.literal('paid'),
  currency: z.literal('eur'), amount_total: z.number().int().positive(), return_url: z.string().url(),
  metadata: z.object({ userId: z.string().uuid(), credits: z.string().regex(/^\d+$/) }),
});
export function identifiedLegacySession(value: unknown, environment: 'sandbox' | 'live') {
  const parsed = legacySessionSchema.safeParse(value);
  if (!parsed.success) return null;
  const s = parsed.data;
  const url = new URL(s.return_url);
  const own = environment === 'live' ? LIVE_ORIGINS.includes(url.origin) : !!allowedOrigin(url.origin);
  const credits = Number(s.metadata.credits);
  if (!own || url.pathname !== '/dashboard' || s.livemode !== (environment === 'live') || !Number.isSafeInteger(credits) || credits <= 0 || credits > 10000) return null;
  return s;
}
