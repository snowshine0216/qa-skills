# MASTER-PLAN — execution plan for XF augmentation backlog

**Mode:** backlog. All canonical autodev phases apply per-item (brainstorming → writing-plans → branch → implement → ship → QA + review → triage-fix → merge).

**PR shape:** A (per-item PRs into the feature branch). Set once here; not switched mid-run.

## Per-mode skill skips

None — backlog mode runs the full pipeline per item.

## Branch strategy

- **Feature branch (synthetic):** `autodev/xf-augmentation-feature` cut from `main` and pushed early in the run, before item 001 starts.
- **Per-item sub-branches:** `claude/xf-augmentation-001` … `claude/xf-augmentation-005`, each PRing into the feature branch (NEVER `main`).
- **Pre-merge gate:** every `gh pr merge` call first verifies the PR base is the feature branch, not a protected branch.
- **Final landing:** Phase 3 leaves the feature branch open. User reviews and lands it on `main` manually.

## Phase adaptations for this repo

| Phase             | Adaptation                                                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| brainstorming     | Opus subagent. Reads the slice of the source spec relevant to the current item plus the ADRs.                                                         |
| writing-plans     | Opus subagent. Plans must cite exact files, exact validator rules, exact test files to add/update, and reference both source spec sections and ADRs.  |
| branch            | Cut sub-branch from the feature branch (NOT from main).                                                                                               |
| implement         | `superpowers:subagent-driven-development` Sonnet. Co-changes within a single item batch into one commit per phase if possible.                        |
| ship              | `gstack-ship` opens PR into the feature branch.                                                                                                       |
| QA                | **Adapted:** no webapp, so `gstack-qa` is run in "code-check" mode. QA subagent runs `npm test` in the touched skill directories, plus an adversarial check defined per item. PASS iff vitest is green AND the adversarial check holds. |
| review            | `superpowers:requesting-code-review` Sonnet — focus on FP-style, validator consistency, prompt regressions, and the "no feature coupling" invariant.  |
| triage-fix        | Standard contract: loop exits only when QA=PASS AND review has zero blockers / latent bugs. No retry budget — environmental stops only.               |
| merge             | Squash-merge into feature branch after pre-merge guardrail confirms base is the feature branch (not `main`).                                          |

## Execution order

Strict sequential: 001 → 002 → 003 → 004 → 005. Each finishes (merged into feature branch) before the next starts. Rationale: each item touches a small surface, so merge conflicts are unlikely, but item 004 depends on items 001+002 being in place (it imports the new retrieve flags and frontmatter contract), and item 005 depends on item 004 (it builds on the Phase 4.5 output files).

## Per-item adversarial checks (for QA phase)

| Item | Adversarial check |
|------|-------------------|
| 001 | Build a synthetic `cross_functional` article in a tmp dir; assert the catalog builder indexes it under the new type and the compile validator rejects it via `--target cross_functional`. |
| 002 | Build a synthetic reservoir of 3 articles (1 universal, 2 domain-tagged with different keywords); assert retrieve with `--type cross_functional --keywords "X Y" --min-overlap 2 --include-universal` returns the universal + only the matching domain-tagged article. |
| 003 | Run `bash skills/qa-plan-gap-miner/scripts/run.sh --help` (exits 0). Run a synthetic Phase 2 transformer test: feed a `gap_findings.json` with one `new` verdict, assert one article file is emitted under `knowledge/cross_functional/` with `status: draft`. Confirm `noFeatureCoupling.test.mjs` passes. |
| 004 | With `FQPO_XF_AUDIT_ENABLED=false`, run a QPO dry-run end-to-end on a fixture and confirm Phase 4.5 is a no-op (no `xf_audit.json` emitted, plan body unchanged). With `FQPO_XF_AUDIT_ENABLED=true` and an empty reservoir, confirm the audit section renders "Patterns evaluated: 0". |
| 005 | Build a synthetic Phase 4.5 output + a synthetic 5b refactor that removes all `[XF-foo]` tags; run reconciliation; assert one row appended to `xf_audit_feedback.jsonl` with verdict `OVERRIDDEN_BY_REVIEW` and the `xf_audit_summary.overridden_by_review` counter increments. Confirm QPO `noFeatureCoupling.test.mjs` passes. |

## Final validation (Phase 3)

After 005 merges into the feature branch:

1. Run the full vitest suite across `skills/strategy-knowledge/`, `skills/qa-plan-gap-miner/`, `skills/qa-plan-orchestrator/`.
2. Confirm `FQPO_XF_AUDIT_ENABLED=false` is the default — QPO behavior unchanged from before this run.
3. Smoke `bash skills/qa-plan-gap-miner/scripts/run.sh --help`.
4. Leave feature branch open with the run dir's PROGRESS.md and write a summary comment on the latest item PR pointing the user to merge.

## Cost budget

5 items × ~5–6 subagent dispatches per item ≈ 25–30 subagent runs total. Estimated 2.5–3.5M tokens. Higher than the prior qpo-backlog-fixes run; acceptable for the surface this spec covers.
