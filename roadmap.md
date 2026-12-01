# Mollie migration
- [x] Add server-selected Mollie checkout, transactional ledger, isolated test balances and authenticated status.
- [x] Disable all legacy creation paths; preserve identified historical reconciliation and Plisio.
- [x] Replace payment UI and legal provider references without changing prices or identity.
- [x] Execute payment regressions and database concurrency tests; document tax blockers and secrets.
- [ ] Finish browser availability check: server reported card available unexpectedly; audit effective credentials/configuration before any checkout.
- [ ] Real Mollie sandbox E2E awaits confirmed test keys and browser availability fix.
- [x] Commit without publishing or creating real charges.
