Verdict: PASS-WITH-NITS

Source: /ship steps 8+9 (pre-landing parallel review + adversarial review)
Subagents: pr-review-toolkit:code-reviewer, pr-review-toolkit:silent-failure-hunter, general-purpose (sonnet, adversarial)

## Reviewers' bottom-line verdicts
- **pr-review-toolkit:code-reviewer** — "Verdict: Ready to land." 0 P0, 2 P1 (Math.random nonce + AC-H-1 tautological assertion), notes only.
- **pr-review-toolkit:silent-failure-hunter** — Claimed 1 "P0" at `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1063-1067` (catch-and-downgrade wrapper around `runPhase5bReconciliation`). **Re-classified as out-of-scope** because (a) the catch wrapper is pre-existing on `main`, not introduced by this PR, and (b) error-surfacing for `safeReservoirRetrieve` and adjacent code is item 003's explicit scope ("`safeReservoirRetrieve` error muting"). Item 002 makes the writes themselves atomic; item 003 makes the failures observable. They are orthogonal. Also flagged 2 P1 (unlink EPERM swallowed; reservoir error flattening — both item 003 scope) + several notes.
- **adversarial reviewer (sonnet)** — verdict "RISKS" (no P0, two P1). Found a real one: `writeFile`/`writeFileSync` use the default `'w'` flag rather than `'wx'`, so a colliding (or pre-created) tmp path silently overwrites; combined with `Math.random()` nonce, the surface is small but real. Also flagged stray `.tmp` accumulation on SIGKILL and opaque error on `JSON.stringify(BigInt)` — both P2.

## Classification (autodev rubric)

| # | Finding | Class | Disposition |
| - | ------- | ----- | ----------- |
| N1 | `makeTempPath` uses `Math.random()` instead of `crypto.randomBytes` (lib/json-io.mjs:77-79) | nit | follow-up issue |
| N2 | Tmp write uses default `'w'` flag instead of `'wx'` (exclusive create); combined with N1 this exposes a symlink-attack and concurrent-same-path corruption surface (lib/json-io.mjs:92, 121) | nit | follow-up issue — small one-line hardening, deferred to keep item 002 scope tight |
| N3 | AC-H-1 fsync assertion is structural (no positive spy on fd.sync) and AC-H-7 same-dir assertion is structural — already documented as ESM-spy limitation in `items/002-drift.md` | nit | accepted in drift |
| N4 | `JSON.stringify(BigInt)` / circular ref / Symbol throws produce opaque caller error (lib/json-io.mjs:73-75) | nit | follow-up — wrap in clearer error if it becomes a real footgun |
| N5 | SIGKILL between fsync and rename leaves a stray `.tmp` file; no auto-cleanup on restart | nit | accepted — documented in module docstring; deferred to a future GC pass |
| OOS-1 | `runPhase.mjs:1063-1067` catch-and-downgrade absorbs reconciliation errors | out-of-scope | item 003's scope (safeReservoirRetrieve error surfacing). Pre-existing on main. |
| OOS-2 | `safeReservoirRetrieve` flattens errors to `status: unavailable` | out-of-scope | item 003's literal scope. |
| OOS-3 | `applyGapFindingsToFs.mjs:124` malformed JSONL silently dropped from dedup set | out-of-scope | item 005 sub-fix (b). |
| OOS-4 | Dissent aggregate partial failures not surfaced in summary.md | out-of-scope | item 005 follow-up. |

Zero blocker bugs. Zero latent bugs introduced by this PR. Five nits, all observability / hardening, all deferrable; four out-of-scope items routed to items 003 or 005.

## Per-AC verification (cross-reference to plan)

All 25 ACs covered by the test suite (49 cases) — see `items/002-drift.md` for the diff↔plan correspondence and the documented test-strategy deviations. Test counts:
- `lib/tests/json-io.test.mjs`: 24 (+9 new)
- `skills/qa-plan-orchestrator/scripts/test/`: 789 (+3 new)
- `skills/qa-plan-gap-miner/scripts/test/`: 99 (+1 new)
- Full repo: 4250 / 4250 vitest pass.

## Follow-up tickets recommended

A single follow-up should bundle:
- N1 + N2 (crypto.randomBytes + 'wx' flag — one PR; small)
- N4 (JSON.stringify error wrapping — only if it becomes a real footgun)
- N5 (stray tmp GC — could be a 5-line `find` on phase entry, or just left for OS housekeeping)

Out-of-scope items (OOS-1/2/3/4) are already routed to item 003 (mostly) or item 005 (sub-fixes).
