CREATE TABLE public.mollie_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL,
 request_id uuid NOT NULL, reference text NOT NULL UNIQUE CHECK(reference ~ '^spyfa_[a-f0-9]{32}$'),
 environment text NOT NULL CHECK(environment IN ('test','live')), profile_id text NOT NULL CHECK(profile_id ~ '^pfl_[a-zA-Z0-9]+$'),
 payment_id text UNIQUE, checkout_url text,
 credits integer NOT NULL CHECK(credits BETWEEN 98 AND 980 AND credits % 98=0),
 amount_minor integer NOT NULL CHECK(amount_minor=credits*100), currency text NOT NULL DEFAULT 'EUR' CHECK(currency='EUR'),
 status text NOT NULL DEFAULT 'creating' CHECK(status IN ('creating','open','pending','authorized','paid','canceled','expired','failed')),
 credited_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(account_id,environment,request_id)
);
GRANT SELECT ON public.mollie_orders TO authenticated; GRANT ALL ON public.mollie_orders TO service_role;
ALTER TABLE public.mollie_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY mollie_orders_owner ON public.mollie_orders FOR SELECT TO authenticated USING(account_id=auth.uid());
CREATE TABLE public.mollie_sandbox_credits(account_id uuid PRIMARY KEY, credits integer NOT NULL DEFAULT 0 CHECK(credits>=0));
GRANT SELECT ON public.mollie_sandbox_credits TO authenticated; GRANT ALL ON public.mollie_sandbox_credits TO service_role;
ALTER TABLE public.mollie_sandbox_credits ENABLE ROW LEVEL SECURITY;
CREATE POLICY mollie_sandbox_owner ON public.mollie_sandbox_credits FOR SELECT TO authenticated USING(account_id=auth.uid());
CREATE TABLE public.mollie_credit_ledger (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES public.mollie_orders(id),
 account_id uuid NOT NULL, environment text NOT NULL CHECK(environment IN ('test','live')), credits integer NOT NULL CHECK(credits>0), created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.mollie_credit_ledger TO authenticated; GRANT ALL ON public.mollie_credit_ledger TO service_role;
ALTER TABLE public.mollie_credit_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY mollie_ledger_owner ON public.mollie_credit_ledger FOR SELECT TO authenticated USING(account_id=auth.uid());
CREATE FUNCTION public.mollie_apply_payment(_order_id uuid,_payment_id text,_reference text,_environment text,_profile_id text,_amount_minor integer,_currency text,_status text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.mollie_orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.mollie_orders WHERE id=_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found'; END IF;
 IF o.payment_id IS DISTINCT FROM _payment_id OR o.reference<>_reference OR o.environment<>_environment OR o.profile_id<>_profile_id OR o.amount_minor<>_amount_minor OR o.currency<>_currency THEN RAISE EXCEPTION 'payment_mismatch'; END IF;
 IF o.credited_at IS NOT NULL THEN RETURN 'already_credited'; END IF;
 IF _status NOT IN ('open','pending','authorized','paid','canceled','expired','failed') THEN RAISE EXCEPTION 'invalid_status'; END IF;
 IF _status<>'paid' THEN UPDATE public.mollie_orders SET status=_status WHERE id=o.id; RETURN 'not_paid'; END IF;
 IF o.environment='test' THEN
  IF NOT EXISTS(SELECT 1 FROM public.payment_test_accounts WHERE account_id=o.account_id) THEN RAISE EXCEPTION 'test_account_not_authorized'; END IF;
  INSERT INTO public.mollie_sandbox_credits(account_id,credits) VALUES(o.account_id,o.credits) ON CONFLICT(account_id) DO UPDATE SET credits=public.mollie_sandbox_credits.credits+EXCLUDED.credits;
 ELSE
  UPDATE public.accounts SET credits=credits+o.credits WHERE id=o.account_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'account_not_found'; END IF;
  INSERT INTO public.credit_recharges(account_id,amount,source,provider_ref) VALUES(o.account_id,o.credits,'mollie',o.reference);
 END IF;
 INSERT INTO public.mollie_credit_ledger(order_id,account_id,environment,credits) VALUES(o.id,o.account_id,o.environment,o.credits);
 UPDATE public.mollie_orders SET status='paid',credited_at=now() WHERE id=o.id;
 RETURN 'credited';
END $$;
REVOKE ALL ON FUNCTION public.mollie_apply_payment(uuid,text,text,text,text,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mollie_apply_payment(uuid,text,text,text,text,integer,text,text) TO service_role;
CREATE TABLE public.legacy_stripe_orders (
 session_id text PRIMARY KEY, account_id uuid NOT NULL, environment text NOT NULL CHECK(environment IN ('sandbox','live')), credits integer NOT NULL CHECK(credits>0), amount_minor integer NOT NULL CHECK(amount_minor>0), currency text NOT NULL CHECK(currency='eur'), session_created bigint NOT NULL, reconciled_at timestamptz
);
GRANT SELECT ON public.legacy_stripe_orders TO authenticated; GRANT ALL ON public.legacy_stripe_orders TO service_role;
ALTER TABLE public.legacy_stripe_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY legacy_stripe_owner ON public.legacy_stripe_orders FOR SELECT TO authenticated USING(account_id=auth.uid());
CREATE FUNCTION public.legacy_stripe_apply(_session_id text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.legacy_stripe_orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.legacy_stripe_orders WHERE session_id=_session_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_legacy_session'; END IF;
 IF o.reconciled_at IS NOT NULL THEN RETURN 'already_credited'; END IF;
 IF EXISTS(SELECT 1 FROM public.credit_recharges WHERE stripe_session_id=o.session_id) THEN UPDATE public.legacy_stripe_orders SET reconciled_at=now() WHERE session_id=o.session_id; RETURN 'already_credited'; END IF;
 INSERT INTO public.credit_recharges(account_id,amount,source,stripe_session_id) VALUES(o.account_id,o.credits,'stripe',o.session_id);
 UPDATE public.accounts SET credits=credits+o.credits WHERE id=o.account_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'account_not_found'; END IF;
 UPDATE public.legacy_stripe_orders SET reconciled_at=now() WHERE session_id=o.session_id;
 RETURN 'credited';
END $$;
REVOKE ALL ON FUNCTION public.legacy_stripe_apply(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.legacy_stripe_apply(text) TO service_role;