# Project architecture

- Client-imported server-function modules load privileged server clients only inside authenticated or trusted handlers, preventing secret-bearing modules from entering browser bundles.
# Payments
- Card checkout provider is decided server-side by `resolveCardMode` (src/lib/revolut-core.ts); the browser never picks it, so rollout gates cannot be bypassed.
- Revolut credits are granted only by the signed webhook after re-fetching the order with the same-environment key, through the locking SQL function `revolut_apply_completed_order`; status endpoints stay read-only.
- Revolut sandbox credits go to `revolut_sandbox_credits` for accounts in `payment_test_accounts` only, never to `accounts.credits`.
- Nothing identifying the user or analyses is sent to Revolut; only amount, EUR, a generic description and an opaque `spyfa_` reference.
- DB integration tests run only with RUN_DB_TESTS=1 and use synthetic fixture UUIDs; Revolut is mocked, no real charges.
