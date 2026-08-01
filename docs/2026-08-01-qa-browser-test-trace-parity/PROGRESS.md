# QA browser-test trace parity — progress

Last updated: 2026-08-01

## Goal

Bring `qa-browser-test` to `qa-plan-orchestrator` trace/audit parity, add a durable
`--scenario priority:P0` filter, and prove it with a live BCIN-8194 P0-only run in the
dashboard at `http://localhost:4317`.

Implementation plan: `docs/superpowers/plans/2026-08-01-qa-browser-test-trace-parity.md`

## Current state

- [x] Stage 1 — Trace identity, durability, provenance, and dispatch bracket.
- [x] Stage 2 — Complete declared/observed phase I/O and structured gate evidence.
- [x] Stage 3 — Durable scenario scope, first-scope-wins resume, and scoped reporting.
- [x] Stage 4 — Integrated browser-test, trace, and repository regression gates.
- [x] Stage 5 — Finalized BCIN-8194 P0 pilot, dashboard evidence, obstacle register,
  handoff, and copy-ready prompts.

The operator's prompt/input/output/artifact exit gate is closed. The product test verdict is still **blocked**, as it
must be: all 11 selected P0 units were either blocked by missing fixtures/accounts (6) or
explicitly unsupported because mobile testing was skipped (5). No P0 unit was falsely marked
passed. The expanded plan's exact-provenance clause has one documented exception: this finalized
pilot predates the executing-worktree provenance fix, so a post-commit rerun is required if the
dashboard must name the exact committed implementation revision.

## Final pilot

| Field | Result |
|---|---|
| Feature / run | `BCIN-8194 / 20260801T081000Z-f3033c81` |
| Library | `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/auth/ui/loginPage` |
| Frozen scope | `priority:P0` |
| In scope | 11 P0 units |
| Out of scope | 46 P1/P2 units |
| Mobile | 5 P0 units recorded as attributed `unsupported`; mobile execution skipped by operator instruction |
| Browser | 6 P0 units blocked by absent dashboards/subscriptions/restricted accounts; 3 produced executor evidence and 3 were stopped by the deterministic fixture-health gate |
| Phase trace | All 13 reserved phases closed and visible; all 14 LLM calls have prompt/output lineage |
| Trace health | Completeness pass; zero verifier violations |
| Engineering verdict | `pass` |
| Product-test verdict | `blocked` |

Run directory:
`/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/20260801T081000Z-f3033c81`

Evidence bundle:
`/Users/xuyin/Documents/Repository/qa-skills/output/verification/qa-browser-test/BCIN-8194/20260801T081000Z-f3033c81`

## Verification ledger

| Gate | Result |
|---|---|
| Pilot exit verifier | Passed: `verdict=pass`, `violations=[]` |
| Scope audit | Passed: exact expression `priority:P0`; no P1/P2 dispatch |
| Dashboard evidence | Captured API projections, YAML snapshots, and six PNG views including operator request, phase expansion, object creation, execution, and completeness |
| Integrated qbt/trace/dashboard suite | Passed: 1,801 suites; 6,289 passed, 11 skipped, 0 failed |
| Vitest repository suite | Passed: 1,391 files, 16,856 tests; 12 skipped |
| Isolation gate | Passed |
| Bats + cleanup-strays | Passed: 133 tests, 2 skipped; cleanup exit 0 |
| `npm run ratchet:qbt` | Passed |
| `npm run ratchet:trace` | Passed: 29 calls across 15 modules |
| Independent final and adversarial review | Passed after TDD fixes: no P0 blockers remain; deferred P1 risks are tracked in `TODOS.md` |
| Secret audit | Passed for the committed worktree/evidence bundle; credential values were not copied into docs or verification evidence |

Verifier command:

```bash
node skills/qa-browser-test/scripts/verifyPilotTrace.mjs \
  --feature BCIN-8194 \
  --scenario priority:P0 \
  --dashboard-url http://localhost:4317 \
  --run-id 20260801T081000Z-f3033c81
```

## Implemented changes

- Unified per-unit and manifest LLM identity so one logical dispatch has one call/usage row.
- Made trace failures sticky, added start/final provenance, and moved state reconciliation
  inside the phase lifecycle.
- Added declared inputs/outputs, observed artifacts, structured gates, raw classifier output
  preservation, and prompt-sidecar durability.
- Added traced post-completion lifecycles for final report, reproduction report, improvement
  suggestions, and report-only GitHub issue handling. A finalized pilot may no longer show a
  phase as `not_run` when that phase produced output.
- Added `--scenario priority:P0` with immutable `execution_scope.json`, exact-ID compatibility,
  conflicting-resume refusal, and distinct `out_of_scope` report semantics.
- Added standard proxy inheritance for Playwright by mapping `HTTPS_PROXY`/`HTTP_PROXY` to
  `PLAYWRIGHT_MCP_PROXY_SERVER` before browser startup.
- Added `verifyPilotTrace.mjs` as a repeatable dashboard/run-integrity exit gate.

## Obstacles and future enhancements

The full actionable register is in the pilot evidence bundle's `pilot-obstacles.md`. The main
items are:

1. `--scenario` currently scopes Stage 6 dispatch only; dependency/profile/object preparation
   still considers the full plan. Propagate scope upstream to avoid P1/P2-only preparation.
2. The source planner contract had 17 route/surface mismatches. Regenerate it upstream; the
   pilot preserved the source and used a digest-recorded run-local normalization.
3. Four role-specific profiles were missing. The pilot used a mode-0600, run-local mapping to
   a non-production admin profile, which does not prove role-specific behavior.
4. Profile snapshots can contain plaintext test credentials. Replace them with runtime secret
   references and redact dashboard projections.
5. The browser needed explicit proxy bootstrap even though `curl` honored standard proxy
   variables. The bootstrap mapping is now implemented and regression-tested.
6. Required dashboard, subscription, Google Sheets, legacy-storage, and restricted-account
   fixtures were absent or not creatable through the current UI. Inventory/provision these
   before a product-verdict rerun.
7. The native subagent API cannot submit a 121,655-character manifest task as a file-backed
   prompt. The pilot used exact manifest indirection; native file-backed dispatch would make
   transport fidelity simpler.
8. The fixture-health gate paused at 54.5%. Two transparent waivers allowed the trace pilot to
   finalize while retaining blocked verdicts; production acceptance must not reuse those
   waivers to claim functional coverage.
9. Mobile testing was explicitly skipped. Five mobile P0 units remain unsupported and require
   Android/iOS execution for a product-complete result.
10. The dashboard emitted only a favicon 404 during evidence capture; functional pages and APIs
    remained healthy.
11. The finalized pilot predates the final provenance-root fix, so its displayed Git SHA came
    from the shared main checkout rather than the executing worktree. The historical run was not
    rewritten. New runs stamp provenance from `resolveRepoRoot()`; the pilot's prompt/I/O/artifact
    lineage and scope audit remain valid.
12. Exact-ID scopes do not yet close dependencies transitively or reject excluded prerequisites;
    this can produce an actionable-but-late scheduler deadlock.
13. Concurrent post-completion resumes do not yet hold a lease across external handler side effects.
14. Post-completion output detection needs structural validation and explicit filesystem-error handling.
15. Dashboard verification fetches need a bounded timeout, and malformed gate attribution should fail closed.

## Next action

No implementation or pilot work remains for this exit gate. Release `0.15.91.0` is in
[PR #595](https://github.com/xuyin_mstr/qa-skills/pull/595) and will merge to `main` after required
checks pass. A later product coverage run should first provision the missing fixtures, profiles,
and mobile capability.
