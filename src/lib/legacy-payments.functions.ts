import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
// Return is read-only. Only historical webhook reconciliation can add credits.
export const getLegacyStripeStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ sessionId: z.string().regex(/^cs_(?:test|live)_[a-zA-Z0-9]+$/) }))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase.from('credit_recharges').select('amount')
      .eq('account_id', context.userId).eq('source', 'stripe').eq('stripe_session_id', data.sessionId).maybeSingle();
    if (error) throw new Error('status_unavailable');
    return { credited: !!row };
  });
