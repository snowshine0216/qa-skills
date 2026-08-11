# Plan: Stage 5 generator-workspace firewall false positive

## Context

The first BCVE-6124 `cutoff_clean` canary attempt failed before QPO Phase 0 with
`GENERATOR_WORKSPACE: prohibited answer, candidate, defect, or evaluator knowledge source`.
The public `createGeneratorWorkspace` boundary in
`skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspace.mjs`
currently rejects any source path containing a segment named `plan-quality`, but the approved
production output coordinate necessarily contains `output/plan-quality/<campaign>/...`.
The attempt remains pristine: zero events and no generator workspace or QPO run.

After the first slice passed, the same attempt exposed a second pre-event mismatch:
the immutable publisher places one verifier-owned receipt beside each materialized knowledge
file. The workspace boundary then hashes both the 276 approved files and 276 receipts against
the frozen content-only digest. The approved files alone reproduce the frozen digest exactly;
the receipt-bearing directory does not.

The user approved this narrow firewall fix on 2026-08-11 and explicitly requested a cheaper
implementation agent. The approved TDD seams are the public `createGeneratorWorkspace`
interface and the production campaign safety process boundary.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Prohibited-source matching | Remove the generic `plan-quality` path-segment ban while retaining the named answer/candidate/defect/evaluator bans and the existing canonical-root, containment, immutable-receipt, and digest checks | Add a path-specific exception for one absolute campaign coordinate | Low; the prohibited set remains centralized |
| Unit seam | Exercise the production-shaped path through `createGeneratorWorkspace` | Export and test `sourceIsProhibited` directly | Low; public-boundary coverage survives refactors |
| Integration seam | Exercise production safety with the real `output/plan-quality/golden-backtest-v1` coordinate | Rely only on the unit regression | Low; the process test is additive |
| Materialized knowledge verification | Re-verify approved knowledge from the existing materialization receipt `files[]` ledger, selecting only entries strictly contained by the canonical knowledge root, and account for each verifier-owned publication receipt explicitly without changing receipt schema | Add `knowledge_files[]` or ignore every filename matching `*.receipt.json` | Medium; a schema change drifts already-issued no-replace bytes, while a broad filename exclusion weakens the firewall |
| Attempt recovery | Preserve attempt 1 and adopt only byte-identical, receipt-bound publications already created before the halt | Delete/recreate runtime state or start attempt 2 | High; either alternative breaks no-replace provenance or the approved canary identity |
| Knowledge ledger ordering | Recompute the frozen tree digest with the campaign's canonical code-unit path ordering (`.toSorted()` / `<` and `>`) | Locale collation via `localeCompare` | Low code cost, high compatibility impact because punctuation/case reorder real corpus paths |
| Workspace knowledge source | Exclude tracked root `/knowledge/` from the sparse generator checkout, then clone only the verified frozen attempt snapshot into that path | Adopt or overwrite the repository knowledge tree | High; either alternative contaminates the measured trial or violates no-replace semantics |
| Pre-event orphan recovery | Remove/recreate only an exact canonical detached workspace when intent is `creating`, durable workspace state is absent, campaign events are empty, and the Git worktree removal targets that exact path | Manual deletion, generic orphan cleanup, or attempt 2 | High; a broader cleanup rule could destroy unrelated worktrees or provenance |
| Frozen design ingestion | Derive QPO design ingestion only from the hash-verified lane family status: `frozen` consumes the materialized provider; explicit `not_applicable` becomes signed `FQPO_DESIGN_INGESTION=skipped`; all other statuses halt | Infer from missing URL/files or pass `--no-design` as an agent decision | High; inference would mix live/operator authority with locked evidence |
| QPO halt diagnostics | Preserve both stdout and stderr in nonzero QPO errors | Report stderr only | Low; current Phase 0 halt text is lost because QPO prints it on stdout |
| Paused-run coordinate | Persist the canonical same-attempt `qpo_run_id` on every QPO pause/halt, including thrown pre-bind failures, and recover only from the deterministic attempt path after canonical containment checks | Leave it absent or infer from a receipt path during authorization | High; without it authorization is impossible, while loose inference could bind a foreign run |
| Spawn-manifest authorization lineage | Treat `pause_reason: spawn_manifest` as an ordinary authorized relay continuation: preserve the existing receipt digest, do not request a new operator decision, and ignore wrapper/materialization failures that occur before QPO re-entry; an actual `CAMPAIGN_RUNTIME: QPO exited` pause still replaces it and requires its own decision | Require a new signed decision after every child manifest | High; per-child signatures make the documented orchestrator loop unreachable and invite fabricated approvals |
| Parent receipt re-entry | Reuse the original parent receipt path recorded in the materialization ledger, never the attempt-local protected copy, so the no-replace derived manifest and receipt bytes remain identical | Feed the attempt-local copy back into materialization | Medium; the bytes match but the receipt's original-path provenance changes and correctly trips immutable-publication drift |

## Assumptions & open questions

- The tracked frozen corpus and approved portable lock remain unchanged.
- The same canary identity (`BCVE-6124/cutoff_clean/trial-1/attempt-1`) remains valid because
  no campaign event, workspace, or QPO run was created.
- No open questions remain; the user approved the fix and these two test seams.

## Out of scope

- Weakening canonical-root, digest, provenance, symlink, containment, answer-set, candidate,
  defect, evaluator, or no-replace protections.
- Editing frozen evidence, portable locks, receipts, or attempt state by hand.
- Starting semantic judges or another trial.

---

## Steps

1. Add one failing public-boundary regression to `workspace.test.mjs` using the production
   `output/plan-quality/golden-backtest-v1/.../approved-inputs/knowledge` shape.
2. Make the smallest `workspace.mjs` change that permits the legitimate campaign namespace
   while preserving every explicit prohibited-source and immutable-snapshot check.
3. Add/adjust production-path coverage in `campaignProductionSafety.test.mjs` and run it red
   before any further implementation needed for that slice.
4. Run focused tests, the complete campaign suite, and diff hygiene before resuming the canary.
5. Add a failing multi-file production QPO regression proving receipt-bearing materialized
   knowledge verifies through its exact publication ledger, while an unlisted/tampered file
   still blocks before workspace/QPO execution.
6. Implement the smallest ledger-bound verification/re-entry behavior, preserving no-follow,
   immutable publication, digest, provenance, and no-replace checks; rerun the same gates.
7. Prove a pre-existing valid materialization receipt and derived manifest are adopted
   byte-identically across the fix; receipt or manifest schema/bytes must not change.
8. Pin punctuation/case-sensitive filenames so receipt-bound digest recomputation uses the
   same code-unit ordering as frozen capture and materialization.
9. Pin a repository fixture with tracked root `knowledge/`; sparse checkout must omit it and
   the verified frozen snapshot must be the sole workspace knowledge source.
10. Add a fail-closed process regression for same-attempt recovery of the exact zero-event
    `creating` orphan, plus rejection cases for any identity/path/state/event mismatch.
11. Pin frozen Confluence/design family status propagation into QPO invocation and refuse
    unsupported/ambiguous statuses before execution; bind the skip to input-lock provenance.
12. Preserve stdout halt text in QPO execution errors so coded Phase 0/2.5 halts remain
    diagnosable, then require a same-attempt operator-decision receipt before resume.
13. Pin thrown QPO failures to a durable canonical `qpo_run_id` in the pause event and add
    recovery coverage for an existing pause that predates this field; never bind foreign paths.
14. Preserve an already-authorized `spawn_manifest` relay across wrapper-only resume failures,
    skip a second operator-decision read for that relay, and prove that a true QPO-exit pause still
    supersedes it. Re-enter with the original parent receipt path bound by the materialization ledger.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Public workspace boundary | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs` | Exit 0 |
| A2 | Production output safety boundary | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs` | Exit 0 |
| A3 | Campaign regression | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign` | Exit 0 |
| A4 | Diff hygiene | `git diff --check` | Exit 0 |
| A5 | Receipt-bound materialized knowledge | `npx vitest run skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/inputMaterialization.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/productionQpoRuntime.test.mjs` | Exit 0 |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Firewall scope | Review the Stage 5 branch diff | Only the generic namespace false positive is removed; answer/candidate/defect/evaluator and immutable-snapshot gates remain visibly enforced | `git diff -- skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/workspace.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/workspace.test.mjs skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/campaignProductionSafety.test.mjs` |
