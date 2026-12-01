import { z } from 'zod';

export type MollieEnvironment = 'test' | 'live';
export const PACKS = Array.from({ length: 10 }, (_, i) => ({ credits: (i + 1) * 98, amountMinor: (i + 1) * 9800 }));
export const creditsSchema = z.number().int().refine(n => PACKS.some(p => p.credits === n));
export const referenceSchema = z.string().regex(/^spyfa_[a-f0-9]{32}$/);
export const paymentIdSchema = z.string().regex(/^tr_[a-zA-Z0-9]{1,64}$/);
export const LIVE_ORIGINS = ['https://spyware.rpjsoftware.com', 'https://spyware-rpjsoftware-com.lovable.app', 'https://project--9a02aa66-84b2-4251-8832-d9d10e4c30cb.lovable.app'];
export const DEV_ORIGIN = 'https://project--9a02aa66-84b2-4251-8832-d9d10e4c30cb-dev.lovable.app';
export function allowedOrigin(value: string): { origin: string; environment: MollieEnvironment } | null {
  let u: URL;
  try { u = new URL(value); } catch { return null; }
  if (u.origin !== value) return null;
  if (LIVE_ORIGINS.includes(value)) return { origin: value, environment: 'live' };
  if (value === 'http://localhost:8080' || value === DEV_ORIGIN || (u.protocol === 'https:' && /^id-preview(?:-[a-z0-9]+)?--9a02aa66-84b2-4251-8832-d9d10e4c30cb(?:\.[a-z0-9-]+)?\.lovable\.app$/.test(u.hostname))) return { origin: value, environment: 'test' };
  return null;
}
export function opaqueReference() { return `spyfa_${crypto.randomUUID().replaceAll('-', '')}`; }
export function packFor(credits: number) {
  const pack = PACKS.find(p => p.credits === credits);
  if (!pack) throw new Error('invalid_package');
  return pack;
}
export const remotePaymentSchema = z.object({
  id: paymentIdSchema, mode: z.enum(['test', 'live']), profileId: z.string().regex(/^pfl_[a-zA-Z0-9]+$/),
  status: z.enum(['open', 'pending', 'authorized', 'paid', 'canceled', 'expired', 'failed']),
  amount: z.object({ currency: z.string(), value: z.string().regex(/^\d+\.\d{2}$/) }),
  metadata: z.object({ reference: referenceSchema }),
  _links: z.object({ checkout: z.object({ href: z.string().url() }).optional() }).optional(),
});
export type RemotePayment = z.infer<typeof remotePaymentSchema>;
export type StoredPayment = { payment_id: string | null; reference: string; environment: string; profile_id: string; amount_minor: number; currency: string };
export function matchesPayment(stored: StoredPayment, remote: RemotePayment): boolean {
  return stored.payment_id === remote.id && stored.reference === remote.metadata.reference && stored.environment === remote.mode && stored.profile_id === remote.profileId && stored.currency === remote.amount.currency && (stored.amount_minor / 100).toFixed(2) === remote.amount.value;
}
export function checkoutHref(remote: RemotePayment): string | null {
  const href = remote._links?.checkout?.href;
  if (!href) return null;
  const u = new URL(href);
  return u.protocol === 'https:' && (u.hostname === 'mollie.com' || u.hostname.endsWith('.mollie.com')) && !u.username && !u.password ? href : null;
}
