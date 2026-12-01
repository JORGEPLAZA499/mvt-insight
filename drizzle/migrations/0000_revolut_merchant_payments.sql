ALTER TABLE public.credit_recharges ADD COLUMN IF NOT EXISTS provider_ref text UNIQUE;

CREATE TABLE public.revolut_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  environment text NOT NULL CHECK (environment IN ('sandbox','live')),
  reference text NOT NULL UNIQUE,
  revolut_order_id text,
  credits integer NOT NULL CHECK (credits BETWEEN 98 AND 980 AND credits % 98 = 0),
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency = 'EUR'),
  status text NOT NULL DEFAULT 'creating' CHECK (status IN ('creating','pending','completed','cancelled','failed','error')),
  credited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (environment, revolut_order_id)
);
CREATE INDEX idx_revolut_orders_account ON public.revolut_orders(account_id);
GRANT SELECT ON public.revolut_orders TO authenticated;
GRANT ALL ON public.revolut_orders TO service_role;
ALTER TABLE public.revolut_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners view own revolut orders" ON public.revolut_orders
  FOR SELECT TO authenticated USING (account_id = auth.uid());

CREATE TABLE public.payment_test_accounts (
  account_id uuid PRIMARY KEY,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.payment_test_accounts TO authenticated;
GRANT ALL ON public.payment_test_accounts TO service_role;
ALTER TABLE public.payment_test_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins view payment test accounts" ON public.payment_test_accounts
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));

CREATE TABLE public.revolut_sandbox_credits (
  account_id uuid PRIMARY KEY,
  credits integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.revolut_sandbox_credits TO authenticated;
GRANT ALL ON public.revolut_sandbox_credits TO service_role;
ALTER TABLE public.revolut_sandbox_credits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners view own sandbox credits" ON public.revolut_sandbox_credits
  FOR SELECT TO authenticated USING (account_id = auth.uid());

CREATE TABLE public.revolut_webhook_events (
  digest text PRIMARY KEY,
  environment text NOT NULL,
  event text,
  revolut_order_id text,
  received_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.revolut_webhook_events TO service_role;
ALTER TABLE public.revolut_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.revolut_apply_completed_order(
  _order_id uuid, _amount_minor integer, _currency text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.revolut_orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.revolut_orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
  IF o.credited_at IS NOT NULL THEN RETURN 'already_credited'; END IF;
  IF o.amount_minor <> _amount_minor OR o.currency <> upper(_currency) THEN
    RAISE EXCEPTION 'amount_mismatch';
  END IF;
  IF o.environment = 'live' THEN
    INSERT INTO public.credit_recharges(account_id, amount, source, provider_ref)
      VALUES (o.account_id, o.credits, 'revolut', o.reference);
    UPDATE public.accounts SET credits = credits + o.credits WHERE id = o.account_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'account_not_found'; END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.payment_test_accounts WHERE account_id = o.account_id) THEN
      RAISE EXCEPTION 'sandbox_account_not_authorized';
    END IF;
    INSERT INTO public.revolut_sandbox_credits(account_id, credits) VALUES (o.account_id, o.credits)
      ON CONFLICT (account_id) DO UPDATE SET credits = public.revolut_sandbox_credits.credits + EXCLUDED.credits, updated_at = now();
  END IF;
  UPDATE public.revolut_orders SET status = 'completed', credited_at = now(), updated_at = now() WHERE id = o.id;
  RETURN 'credited';
END $$;
REVOKE ALL ON FUNCTION public.revolut_apply_completed_order(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revolut_apply_completed_order(uuid, integer, text) TO service_role;