# Stage 2 FI1 gateway fixture ownership amendment

Status: **proposed; not approved**. Date: 2026-09-24. This adds exactly three existing test paths to the writable Stage 2 FI1/FI2 integration scope. It does not change production ownership or any prior approved artifact bytes.

## Context

After the approved FI2 budget source stopped trusting caller `plannedUsage` and `clock`, a 42-file/309-test exploration/auxiliary adjacency found two remaining, unrelated fixture failures outside all approved writable test indexes:

1. `skills/qa-browser-test/scripts/test/execution-control/auxiliaryActionCli.test.mjs`: all 18 gateway cases call `reserveActionBudget` in a fixture with only `run.json` and caller-provided usage/time. Production correctly rejects with `ACTION_BUDGET_SOURCE_INVALID` because no committed policy/manifest exists. Its fixed 2026-09-24 clock sequence also predates a host-time v2 reservation.
2. `skills/qa-browser-test/scripts/test/exploration/admissionReservationRecovery.test.mjs`: the reservation-only crash case has a committed policy/manifest but no `run.json`; budget source correctly rejects the missing run authority with `ENOENT`. Its injected usage/time no longer grant budget authority.
3. `skills/qa-browser-test/scripts/test/exploration/terminalAuthority.test.mjs`: five direct commit/recovery cases use the approved shared terminal fixture without an exact runtime binding, so the operator account lease correctly rejects before their forged receipt, pointer, usage and duplicate-event assertions with `AUXILIARY_LEASE_AUTHORITY_MISSING`. The shared fixture already supports `{runtimeBinding:true}` for direct commits; termination-evidence tests must retain the default and install their exclusive binding themselves.

These tests verify gateway permit/timeout/termination and reservation void/recovery semantics. Their setup must use current durable authority without weakening those assertions. FI1c parent-receipt fixture migrations in already approved paths are a separate active slice.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Gateway fixture | Commit a valid opt-in policy and frozen manifest, then reserve v2 budget from that source; derive the fixture clock anchor from the actual `reserved_at` | Restore caller budget/clock injection | Low test setup cost; alternative invalidates FI2 authority |
| Gateway clock cases | Give `runAuxiliaryActionCli` only the started/completed fake times it now consumes; retain timeout, overshoot, expired-before-invoke and permit-first assertions | Preserve stale three-call clock sequence | Low; stale sequence no longer tests the intended boundary |
| Reservation crash fixture | Write a valid run ID and current policy/manifest/task authority before reserve; keep exact no-pointer/no-actor void proof | Mock budget source | Low; mock masks crash/restart behavior |
| Direct terminal authority | Request `{runtimeBinding:true}` in direct terminal tests only; leave shared fixture default and termination tests unchanged | Remove lease requirement or prebind every shared fixture | Low; alternative masks authority or conflicts with termination evidence |
| Ownership | Add only the three named test paths | Treat audit inventory as writable | None for runtime, high for G1 auditability |

## Assumptions and open questions

- FI2 production budget and gateway behavior remains authoritative. The tests may inject a clock into the **external gateway timing seam**, but production reservation and permit admission still use host time.
- No open product behavior choice. If a test exposes a production bug after fixture migration, diagnose it separately rather than relaxing the budget source to pass this amendment.

## Out of scope

Production files, other tests, baseline changes, planned coverage credit, Stage 3, shipping and integration.

## Numbered work item

1. **FI1-G — migrate gateway/recovery/direct-terminal fixtures** (R3/R4/R5). Exact newly writable paths are the three in Context. RED: run all three named suites on current source and record 18 `ACTION_BUDGET_SOURCE_INVALID` gateway cases, the missing-run reservation case and five direct-terminal `AUXILIARY_LEASE_AUTHORITY_MISSING` cases with nonzero discovered tests. GREEN: in the gateway fixture, write committed opt-in policy/manifest/bindings/task and keep the exact booked browser dispatch identity; call real `reserveActionBudget` without injected planned usage/clock, use its `reserved_at` as the gateway fake-clock anchor, and adjust started/completed arrays to preserve 30-second permit, 32-second timeout overshoot, deadline refusal after permit, and no-lock-across-browser-call assertions. In reservation recovery, write matching `run.json`/policy run ID and task authority, reserve v2 from durable source and preserve no-pointer/no-booking/no-actor/no-lease void proof plus unreadable-reservation hold. In direct terminal authority cases only, request the approved shared fixture's `{runtimeBinding:true}` and retain forged receipt/pointer/usage/event rejection; do not alter termination-evidence tests or the shared fixture default. No new planned unit/check/credit. Rollback reverts these test-only fixture edits if FI2 rolls back.

## Verification

| ID | Literal command | Pass condition |
|---|---|---|
| FI1-G-A1 | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/auxiliaryActionCli.test.mjs skills/qa-browser-test/scripts/test/exploration/admissionReservationRecovery.test.mjs skills/qa-browser-test/scripts/test/exploration/terminalAuthority.test.mjs skills/qa-browser-test/scripts/test/exploration/actionBudget.test.mjs` | Nonzero discovered tests; all pass; gateway still consumes before invoke, caps timeout, records overshoot and refuses unsafe argv/expired action; void and terminal forgery proofs exact |
| FI1-G-A2 | `npm run ratchet:qbt` | Exit 0 |
| FI1-G-A3 | `git diff --check` | Exit 0 |

Eyeball: none; these are test fixtures. Coverage map: gateway and crash recovery are FI1-G-A1; source layout and diff hygiene FI1-G-A2/A3.

## Review and approval boundary

Independent cold and cross-stage reviews must find no material gap; then the user must approve these exact three writable paths under the Stage-2-only G1 exception. Do not edit any of the three tests before approval. This amendment does not accept subsequent GREEN evidence.
