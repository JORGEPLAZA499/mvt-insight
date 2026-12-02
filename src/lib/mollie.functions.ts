import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { creditsSchema, referenceSchema } from './mollie-core';
import { cardAvailability, startMollieCheckout } from './mollie.server';

import { billingSchema } from './invoice-billing';

const originSchema = z.object({ origin: z.string().url().max(256) });
function checkedOrigin(origin: string): boolean {
  return getRequestHeader('origin') === origin;
}
export const getMollieAvailability = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(originSchema)
  .handler(async ({ context, data }) => {
    if (!checkedOrigin(data.origin)) return { available: false };
    const selection = await cardAvailability(context.userId, data.origin);
    return { available: !!selection, environment: selection?.environment ?? null };
  });
export const createMollieCheckout = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(originSchema.extend({ credits: creditsSchema, requestId: z.string().uuid(), billing: billingSchema, quoteId: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    if (!checkedOrigin(data.origin)) return { error: 'card_unavailable' as const };
    try { return await startMollieCheckout(context.userId, data.credits, data.requestId, data.origin, data.billing, data.quoteId); }
    catch { return { error: 'checkout_failed' as const }; }
  });
export const getMollieOrderStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ reference: referenceSchema }))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase.from('mollie_orders').select('status,credits,environment,credited_at')
      .eq('account_id', context.userId).eq('reference', data.reference).maybeSingle();
    if (error) throw new Error('status_unavailable');
    if (!row) return { found: false as const };
    return { found: true as const, status: row.status, credits: row.credits, environment: row.environment, credited: !!row.credited_at };
  });
