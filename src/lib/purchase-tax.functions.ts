import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { creditsSchema } from './mollie-core';
import { allowedOrigin } from './mollie-core';
import { createPurchaseTaxQuote } from './purchase-tax.server';

const quoteSchema = z.object({
  gateway: z.enum(['mollie', 'plisio']),
  credits: creditsSchema,
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  customerType: z.enum(['individual', 'business']),
  origin: z.string().url().max(256),
});

export const getPurchaseTaxQuote = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(quoteSchema)
  .handler(async ({ context, data }) => {
    if (getRequestHeader('origin') !== data.origin) return { error: 'quote_unavailable' as const };
    const selected = data.gateway === 'mollie' ? allowedOrigin(data.origin) : null;
    if (data.gateway === 'mollie' && !selected) return { error: 'quote_unavailable' as const };
    const environment = data.gateway === 'plisio' ? 'live' : selected!.environment;
    try {
      const quote = await createPurchaseTaxQuote(context.userId, data.gateway, environment, data.credits, data);
      return { quoteId: quote.id, decision: quote.decision };
    } catch {
      return { error: 'quote_unavailable' as const };
    }
  });
