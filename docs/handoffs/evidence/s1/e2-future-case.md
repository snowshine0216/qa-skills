# Stage 1 E2 — future configured case

Primary evidence:

- `skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/casePreparation.test.mjs`
  uses synthetic ticket `QAT-9001`, campaign `future-cohort`, one immutable
  request, and the existing case-scoped preparation seam.
- The test titled "uses one immutable request to emit every ordered contract
  for an unrelated configured Jira ticket" verifies the request emits the
  case capture request, selector provenance, capture plan, capture contract,
  and capture manifest without adding `QAT-9001` to production code.
- `campaignConfig.test.mjs` proves the unrelated configured Jira ticket is
  accepted from campaign data.
- `cliArgs.test.mjs` proves the unchanged `prepare --case --capture-request
  --capture-authorization` front door accepts that configured ticket.

Automated evidence: Stage 1 A1 passed 36 tests with exit 0 on 2026-08-11.

Human check: confirm the synthetic ticket appears only in tests/fixtures and
that production acceptance is derived from selected campaign/request data.
