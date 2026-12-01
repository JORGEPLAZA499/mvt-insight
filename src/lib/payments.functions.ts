import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
// Retired RPC: old clients cannot create new Stripe sessions, regardless of flags or environment.
export const createCreditsCheckout = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ error: 'legacy_checkout_disabled' }));
