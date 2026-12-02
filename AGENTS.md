# Project architecture

- Client-imported server-function modules load privileged clients only inside authenticated or trusted handlers, keeping secrets out of browser bundles.
# Payments
- New card checkout uses Mollie only; authenticated server functions validate the browser Origin and select mode from the allowlist, because the browser must never choose credentials or provider.
- Mollie API keys bind the website profile; persist and validate profileId, environment, owner, reference, amount and currency on every reconciliation to prevent cross-project or cross-environment crediting.
- Only authenticated-provider webhook re-fetches may call the locking `mollie_apply_payment` SQL function; return/status functions are read-only to prevent forged redirects and double credits.
- Test credits go only to `mollie_sandbox_credits` for authorized payment-test accounts, because they must never purchase forensic work.
- Provider request payloads are explicit allowlists of payment data and opaque references; never import analysis code into payment modules, because analyses and their paths must not reach payment providers.
- Legacy checkout RPCs and legacy provider clients reject mutations unconditionally; historical Stripe reconciliation requires a paid, pre-cutover, own-domain session and uses a locking ledger function.
- Database integration tests require RUN_DB_TESTS=1, use isolated synthetic accounts, and mock all provider calls, because tests must not charge real money or alter real-user balances.
# Invoices
- Invoice e-mail send keys rotate only via `rpj_invoice_rotate_send_key` on 409 run_failed or a coded 400/403/422 pre-acceptance rejection; timeouts and ambiguous errors reuse the key, because a possibly-accepted send must never be duplicated.
- `send-policy.ts` stays pure (no I/O) so the rotation rules are unit-tested with Deno.
