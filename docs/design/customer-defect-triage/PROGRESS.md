# Customer Defect Triage Progress

Updated: 2026-08-03

## Current position

- Integration branch: `codex/customer-defect-triage`
- Just closed: [Stage 1 — Data Fidelity](./stage-1-data-fidelity.md)
- Next plan: [Stage 2 — Comment Consolidation](./stage-2-comment-consolidation.md)
- Stage 1 gate: **green**, approved by `xuyin`, tied to integration commit `af18544f411d77ad61a18bac9718065cbcda1e3b`
- Stage 2 entry: **ready**; no Stage 2 implementation has started

## Roadmap status

| Stage | Status | Evidence |
|---|---|---|
| Design package | Complete | Roadmap, seven detailed stage plans, and Stage 8 outline are present |
| 1 — Data fidelity | Green and closed | PR #613 merged; A1–A4 passed; E1 approved; gate validates on the integration branch |
| 2 — Comment consolidation | Ready | Stage 1 prerequisite gate passes; no implementation started |
| 3 — Lifecycle partitions | Blocked by Stage 2 | No implementation started |
| 4 — Owner shadow evaluation | Blocked by Stage 3 | No implementation started |
| 5 — Closed knowledge sync | Blocked by Stage 4 | No implementation started |
| 6 — Teams and review server | Blocked by Stage 5 | No implementation started |
| 7 — Scheduling and cutover | Blocked by Stage 6 | No implementation started |
| 8 — Follow-up reproduction | Outline only | Detailed plan deferred pending user discussion |

## User requirements now represented

- Complete Jira issue/comment/changelog ingestion, including closure discovery.
- Human/automation contradiction preservation.
- Unprocessed, processing, and closed notification streams.
- Jira assignee as primary owner and proposed-owner pass-ratio gate.
- Closed-defect knowledge synchronization.
- Schedulable server workflow.
- Future support-comment follow-up, reproduction, investigation, Jira progress comment, and notification loop in Stage 8.

## Stage 1 work log

- [x] Review Stage 1 plan critically.
- [x] Confirm the existing Codex worktree is isolated and not on `main`, `master`, or `m2021`.
- [x] Load executing-plans, TDD, writing-good-tests, skill-creator, and handoff instructions.
- [x] Task 1 RED: write CLI and gate tests and observe expected failures.
- [x] Task 1 GREEN: initialize/customize the skill shell and pass focused tests.
- [x] Task 2: add complete Jira pagination.
- [x] Task 3: add field resolution and source queries.
- [x] Task 4: normalize, redact, and persist source records.
- [x] Task 5 automated: reconcile the approved six-issue live Jira sample and prepare E1 evidence.
- [x] Task 5 human: review `reconciliation.md` and approve E1.
- [x] Task 5 closeout: commit the candidate, capture commit-bound evidence, merge PR #613, and write the green gate.

## Deviations and decisions

- Stage 8 was added as an outline only, as requested; no implementation contract or thresholds have been invented.
- The original design branch was normalized into integration branch `codex/customer-defect-triage` and Stage 1 branch `codex/customer-defect-triage-s1`; PR #613 was squash-merged back into the integration branch.
- The squash changed the promoted commit SHA, so A1–A4 and E1 gate evidence were regenerated against integration commit `af18544f411d77ad61a18bac9718065cbcda1e3b` before the gate was written.
- Skill initialization used the system `init_skill.py` generator in a temporary directory, then applied the generated structure after the first tests were observed red. This satisfied both the skill-creator and repository TDD contracts.
- Jira's field catalog exposes `Affected Customers`, `Latest Status`, and `Release`, while JQL uses type-qualified references such as `affected customers[paragraph]`. Configuration now models catalog and JQL names separately and resolves the live IDs uniquely instead of conflating the two.
- The generic system skill validator rejects repository-required `version` and `command` frontmatter keys. Repository validation and the real `bin/qa-skills run customer-defect-triage` dispatcher are authoritative for this repository; the incompatibility is retained as a documented deviation.
- `npm ci` was required because dependencies were absent. It reported the repository's existing audit state (12 vulnerabilities: 5 moderate, 6 high, 1 critical); no automatic audit fix was applied.

## Latest verification

- Focused Stage 1 suite on the integration commit: **pass**, 8 files / 62 tests.
- Live reconciliation: **pass**, 6 issues / 0 missing / 0 extra / 0 metadata mismatches.
- Persisted-artifact credential scan: **pass**, 8 files / 0 findings.
- Full `npm test`: **pass** on the fresh closeout run — 1,412 Vitest files / 17,017 tests passed with 12 intentional skips; isolation, 133 Bats checks, and 13 cleanup-stray checks all passed.
- Stage 1 gate validation: **pass** — `Stage 1 gate: green`.
- Generic system `quick_validate.py`: expected compatibility failure on repository-required `version` and `command` frontmatter.

## Next command

Create the isolated Stage 2 branch: `git switch -c codex/customer-defect-triage-s2`. Then run `bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1` before the first Stage 2 task.
