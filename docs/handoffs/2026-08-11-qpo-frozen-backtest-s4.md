# Handoff — QPO frozen backtest Stage 4

## Goal

Complete Stage 4 of
`docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`: freeze
reviewable evidence for BCVE-6124, BCFR-4963, and BCED-5432 without generating
a plan or measured trial.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-08-qpo-frozen-evidence-backtest.md`
- Current: **Stage 4 — Freeze all three cases**
  - Milestone: "All three cases have complete, reviewable frozen catalogs and a passing `inputs.lock.json`; no plan has been generated."
- Next after approval: **Stage 5 — BCVE-6124 canary**
  - Milestone: "BCVE-6124 `cutoff_clean` trial 1 completes ordinary QPO with frozen evidence, valid receipts, exact checks, terminal Phase 7 knowledge work, and zero live retrieval."
- Remaining after that: Stages 6–9 from the same plan
- Integration branch: `codex/golden-backtest-handoff`
- Worktree kept at `/Users/xuyin/.codex/worktrees/b1af/qa-skills`

## Branch + PR

- Branch: `codex/golden-backtest-handoff-s4`
- PR: none yet
- Trusted frozen-input pin: `72a2ad4e9c2ed1045987fd7022cf29fc4cfbb8cb`

## Environment & ports

- No service or port is required for the current artifact audit.
- Output root:
  `/Users/xuyin/.codex/worktrees/b1af/qa-skills/output/plan-quality/golden-backtest-v1`
- Credentials remain in the main repository `.env`; do not print or copy them.
- Do not run any Stage 5 `run`, `resume`, or plan-generation command.

## Done (with evidence)

- [x] All ten source families and six lane locks were captured and parent-attested
  at the trusted pin — evidence: external frozen-input root and
  `reports/input-digest-ledger.json`.
- [x] BCED-5432 Figma was recaptured as five focused functionality views plus an
  overview — evidence:
  `frozen-inputs/BCED-5432/design_shadow/provider-artifacts/figma/`.
- [x] Provider evidence is projected into ordinary QPO Jira, GitHub, Confluence,
  Figma, wiki, XF, capability, deep-research, and supplemental-research artifact
  contracts — evidence: every lane's `qpo-phase1/`,
  `qpo-research-projections/`, and `trial-*.manifest.json`.
- [x] Production preparation printed `INPUTS_PREPARED`.
- [x] Production input-only verification printed `INPUTS_VALID` after the
  internal-defect quarantine re-pin.
- [x] No `trials/` directory exists.
- [x] The quarantine fix is committed as
  `72a2ad4e9c2ed1045987fd7022cf29fc4cfbb8cb` (`fix(qpo): quarantine frozen
  internal defects`). Raw Jira/GitHub captures are audit-only; generator-visible
  Jira projections require cutoff-valid, non-Defect/Bug rows.
- [x] The superseded derived locks and projections were archived, not deleted,
  under
  `output/plan-quality/golden-backtest-v1/rejected/2026-08-11-internal-defect-quarantine-72a2ad4e/`.
- [x] All six lane locks were rebuilt by the dedicated
  `qa-frozen-evidence-capture` role on `gpt-5.6-terra`, parent-attested, and
  incorporated into a new aggregate lock.
- [x] An independent six-lane audit found zero Defect/Bug rows in every
  generator-visible `jira_related_issues_<KEY>.md`, verified every projected key
  is cutoff-valid, and confirmed the root feature remains present. Related-row
  counts per lane are BCVE 60, BCFR 8, and BCED 11.
- [x] All 18 trial manifests omit raw `context/jira.json` and
  `context/github.json`; each lane lock retains those complete raw captures only
  as `audit_only: true`, `generator_visible: false`, under `audit/` targets.
- [x] The compact tracked provenance lock and campaign README are refreshed and
  staged for the final Stage 4 commit.
- [x] Audited GitHub independently: eligible/search keys exactly equal the
  cutoff-valid non-defect Jira partition in all six lanes; no included PR has a
  Defect/Bug route; no included PR is generator-hidden; and no included PR uses
  an unapproved Jira key. BCVE has eight mixed-defect candidates, all excluded.

## Remaining (ordered)

- [ ] Obtain explicit `INPUT-LOCK-APPROVAL`, then commit the staged compact lock,
  README, and handoffs as `test(qpo): lock frozen backtest inputs`.

## Deviations

- Live Stage 4 exposed missing capture adapters, trust-boundary gaps, native QPO
  projection gaps, and repository-colliding PR numbers. These were repaired with
  TDD before the current lock was accepted.
- The full aggregate lock and raw evidence remain gitignored under `output/`;
  only compact digest provenance is tracked.
- The audit confirmed a quarantine-boundary bug rather than a source-capture
  error. The complete raw Jira trees remain frozen for evaluation and audit, but
  they are no longer part of the generator materialization contract.
- The full `npm test` run completed with 1,676 Vitest files passing plus all
  isolation, Bats, and cleanup gates passing; eight tests in the unrelated
  knowledge-dashboard review-center file timed out under full-suite load. Its
  isolated rerun passed 29/29. The focused frozen-evidence suite passed 61/61.

## Awaiting human confirmation

- The internal-defect quarantine audit has passed. Stage 4 is stopped at
  `INPUT-LOCK-APPROVAL`; no Stage 5 run, resume, or plan-generation command has
  been executed.
- Before approving, the human should still review the digest ledger, BCED
  semantic Figma views, GitHub PR artifacts, and wiki/XF/Confluence projections.

## Gotchas & landmines

- Jira's source catalog intentionally preserves a complete root tree, including
  defect and post-cutoff rows, for auditability. Generator visibility is decided
  by the partition and QPO-native projections; do not equate raw-catalog presence
  with generator exposure without tracing the manifest target.
- GitHub PR numbers are repository-local. Always use the canonical `owner/repo#N`
  identity when checking completeness or duplicate dispositions.
- Existing frozen outputs and receipts are no-replace and digest-bound. Do not
  edit them in place; archive and re-pin if a code fix changes derived artifacts.
- A fresh research lane can hit a concurrent first-`mkdir` race in
  `bindReviewedResearchBodies`; the current frozen captures are complete.

## Next command to run

Await explicit `INPUT-LOCK-APPROVAL`. After approval, commit the already staged
compact lock, campaign README, and handoffs; do not start Stage 5 in the same
step.
