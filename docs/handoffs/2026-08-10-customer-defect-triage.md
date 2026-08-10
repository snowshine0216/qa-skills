# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving the Stage 1→7 gates, human approvals, real outer-orchestrator evidence, and production model boundary.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`.
- Just closed: **Stage 1 — Revised five-project source fidelity** ([PR #688](https://github.com/xuyin_mstr/qa-skills/pull/688), squashed into `codex/customer-defect-triage` as `031023039a9c321b83117abe76f615861ca794cd`).
- Exact reviewed Stage 1 candidate: `f50a8cc1fa902eff083e6cc6723b79bc869414d3`; its A1–A5/E1–E2 gate is green.
- In progress: **Stage 2 — Comment consolidation and real outer-orchestrator evidence**.
  - Milestone: "Complete sanitized source evidence becomes provenance-bearing observations and deterministic triage states, while every model-dependent extraction pauses at a strict manifest/result/resume boundary and one real exact-commit authenticated-outer-orchestrator capture is independently approved."
- Remaining after that: Stage 3 — lifecycle replay; Stage 4 — owner research and calibrated proposals; Stage 5 — closed-defect knowledge synchronization; Stage 6 — service/dashboard/actions/delivery; Stage 7 — scheduling and rollout.
- Stage branch: `codex/customer-defect-triage-s2`, created from the integration handoff commit in the kept worktree at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`.
- Integration branch: `codex/customer-defect-triage`.

## Approved Stage 2 design amendments

The user explicitly approved both amendments on 2026-08-10. The canonical design and implementation plan now bind them:

- `processedBy[]` is the sole stored processing fact. It contains every distinct approved-roster QE with qualifying body-free work evidence, ordered deterministically by account ID and carrying evidence references/timestamps. Repeated facts deduplicate identity; multiple QEs are all preserved.
- Processed state is derived only as `processedBy.length > 0`. `processingEvidenceStatus: complete | unresolved` distinguishes a trustworthy empty array from incomplete evidence; there is no redundant stored boolean.
- Comment bodies remain excluded. Retain only issue key, author `accountId`, comment ID/timestamp, Jira/source revision, as-of cutoff, roster version/hash, lifecycle generation, and derivation reason such as `roster_comment`.
- Use exact Jira `accountId`, never display name or email. Apply roster effective intervals/restrictions at the comment timestamp and fail closed on missing identity or stale/incomplete approval/evidence.
- Assignment is a separate dimension. While a dashboard command is pending, show `assignmentCommand.selectedAccountId`; after a trusted Jira reread, show `currentAssignee`. Assignment alone never adds an entry to `processedBy[]`.
- Proposal correctness uses any-match semantics: true if the proposed account ID appears anywhere in a complete non-empty `processedBy[]`; false only for a terminal complete non-empty array without the proposal; null for empty or unresolved evidence.
- `BCDA-10700` remains `membershipReason: not_triage_eligible`. Every rostered comment author is preserved in `processedBy[]`, the issue contributes once to overall processed statistics and once per distinct QE, and the dashboard processing filter exposes it without changing active-triage membership.
- Stage 2 preserves the body-free author/timestamp provenance; Stage 4 performs the roster join and processing derivation; Stage 6 exposes processors, processing status, pending selection, confirmed assignee, filters, and reconciled counts.

The approved promotion protocol binds reviewed candidate `f50a8cc1fa902eff083e6cc6723b79bc869414d3`, its tree-equivalent squash `031023039a9c321b83117abe76f615861ca794cd`, the allowed-path handoff/closeout chain, and the first Stage 2 trust-bootstrap commit in one content-addressed independently approved seal. The gate validates current `HEAD` as a first-parent descendant of that bootstrap and rejects missing, duplicate, replaced, drifted, rewritten, or unbound evidence. It never accepts an arbitrary historical green gate.

## Branch + PR

- Current branch: `codex/customer-defect-triage-s2`.
- Stage 1 PR: [#688](https://github.com/xuyin_mstr/qa-skills/pull/688) — merged.
- Stage 1 PR candidate: `f50a8cc1fa902eff083e6cc6723b79bc869414d3`.
- Integration squash: `031023039a9c321b83117abe76f615861ca794cd`.
- Stage 2 branch was created after approval: `codex/customer-defect-triage-s2`.

## Environment & ports

- Verified toolchain: Node.js `v25.8.1`, npm `11.11.0`.
- Planned internal service: unauthenticated `0.0.0.0:4319`; no service is running yet.
- Durable output root: `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/`.
- Stage 1 gate/evidence: `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/`.
- Live Jira reads require `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN`, loaded through `lib/env.mjs` from ignored environment files. Never print or commit them.
- Local SDD records remain gitignored under `.superpowers/sdd/2026-08-09-customer-defect-triage-implementation/`.

## Done (with evidence)

- [x] Implemented exact five-project Jira source scope for `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`; `BCEN` and `BHDE` remain excluded.
- [x] Preserved complete search/comment/changelog pagination, sanitized source-record v2 normalization, recursive redaction/quarantine, atomic generation publication, replay verification, and commit-bound gate evidence.
- [x] Approved Jira Integration as the sole active support actor: `712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c`. This is a separate Jira account from xuyin/Xue Yin (`5c6689ca27daf22edc5dc5be`).
- [x] Deferred Case Status semantics while binding `caseStatusCandidate` to Jira `customfield_10128`; fail-closed review remains green.
- [x] Fixed the final landing blocker test-first: a missing, empty, whitespace, or unusable Executive Escalation JQL mapping now fails closed. Scoped re-review approved the fix with no residual finding.
- [x] Exact candidate Stage 1 suite: 20 files / 257 tests passed.
- [x] Exact candidate A1–A5: A1 excluded acceptance 0; A2 29/29; A3 excluded records 0 and replay mismatches 0; A4 22/22; A5 approved with one active support account and fail-closed Case Status.
- [x] Fresh read-only E1 at `f50a8cc1`: 33 candidates, 0 mismatches, 0 excluded projects, 215 comments, and 884 changelog entries; reasons were 3 `escalated`, 5 `untouched_unscheduled`, and 25 `not_triage_eligible`.
- [x] Human E1 sampling and E2 approval were confirmed; exact-HEAD gate wrote green for `f50a8cc1`.
- [x] Repository-wide `npm test`: 1,638 Vitest files / 19,413 tests passed, 1 file skipped / 12 tests skipped; isolation gate passed; 153 Bats tests passed (2 skipped); cleanup 13/13 passed.
- [x] Pre-push gate: 135 files / 2,478 tests passed.
- [x] Version/changelog advanced to `0.16.42.2`; Stage 1 merged through PR #688 as `03102303`.
- [x] Refactored and approved the processing model: `processedBy[]` preserves all qualifying QEs; `processingEvidenceStatus` resolves empty-versus-unknown; assignment uses pending `selectedAccountId` and confirmed `currentAssignee` separately.
- [x] Refactored and approved the Stage 1→2 entry model: candidate/squash/closeout/bootstrap promotion closure plus protected independent seal; no exact-current-Stage-1-HEAD deadlock and no unbound historical bypass.
- [x] Updated the design/plan verification tables for body-free author provenance, multi-QE statistics, any-match correctness, assignment separation, `BCDA-10700`, and promotion-chain mutation cases.
- [x] Created `codex/customer-defect-triage-s2` from the integration handoff commit.

## Remaining (ordered)

- [ ] Commit this approved docs/handoff amendment as the sole allowed-path closeout commit for the promotion closure.
- [ ] Execute Stage 2 Task 2.1 through the plan-identified SDD workspace: fresh `gpt-5.6-terra`/high implementer, mandatory red-green-refactor evidence, fresh `gpt-5.6-sol`/high review, then exact-bootstrap human promotion approval before Tasks 2.2–2.6.
- [ ] Execute Tasks 2.2–2.6 sequentially with fresh cheaper `gpt-5.6-terra` implementers and fresh task reviews. Preserve comment-author `accountId` and timestamp provenance through sanitization and manifest/result/resume boundaries without comment bodies.
- [ ] Capture one real exact-commit authenticated-outer-orchestrator manifest/dispatch/result/resume chain, obtain independent E2 approval, run A1–A5/E1–E2, and close Stage 2 with `stage-done`.
- [ ] Carry the approved `processedBy[]`/assignment/statistics requirements into Stage 4 and Stage 6 without reintroducing a processed boolean or winner-only processor field.
- [ ] Address or deliberately schedule the Stage 1 P1 reliability items recorded under `Customer defect triage follow-ups` in `TODOS.md` before unattended Stage 7 rollout.

## Deviations

- Stage 1 required multiple explicitly authorized exceptional fix/re-review waves because review found load-bearing evidence-freshness, replay, and fail-closed field-binding defects. Every blocking finding was fixed test-first and re-reviewed before landing.
- The final full repository suite is green; the earlier handoff's load-timeout limitation did not recur.
- The final exact-candidate E1 retry initially returned a transient `fetch failed`; an immediate read-only retry succeeded with zero mismatches and unchanged candidate counts.
- Stage 1 evidence is bound to PR candidate `f50a8cc1`, while the mandatory squash created integration commit `03102303`. The required handoff commit advances integration again. This exposes the pre-existing Stage 2 exact-`HEAD` entry-contract incompatibility described above; it must be designed, not bypassed.

## Awaiting human confirmation

- None for the docs amendment; the user explicitly approved it and authorized Stage 2 implementation.
- Task 2.1's independently reviewed exact-bootstrap promotion seal still requires the plan's real human approval at that evidence boundary; do not write `--approved-by xuyin` before that confirmation.

## Gotchas & landmines

- `not_triage_eligible` means the issue remains valid source data but does not satisfy the current active-triage predicate; it must not be discarded. `processedBy[]` is a separate downstream dimension.
- `BCDA-10700` is the acceptance example for comment-derived multi-QE processing. Do not change Stage 1 membership semantics merely to make it processed.
- Do not treat dashboard selection or Jira assignment as processing. Pending assignment is `assignmentCommand.selectedAccountId`; confirmed assignment is `currentAssignee`; processing requires separate qualifying evidence.
- Keep `caseStatusCandidate`/`customfield_10128` deferred until a later explicit semantic decision.
- Keep Jira Integration and xuyin identities distinct; all identity comparisons use exact Jira `accountId`.
- Do not reuse the Stage 1 gate as if it were current integration `HEAD`; Task 2.1 must produce and validate the approved bound promotion closure/seal before domain work.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`; its SHA-256 must remain `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b`.
- Deferred P1s are explicit in `TODOS.md`: stale record pruning, Jira snapshot TOCTOU, rebuild serialization/temp-file uniqueness, operational I/O propagation, excluded-input accounting, and authenticated approval provenance.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills && test "$(git branch --show-current)" = "codex/customer-defect-triage-s2" && /Users/xuyin/.codex/plugins/cache/openai-curated-remote/superpowers/6.2.0/skills/subagent-driven-development/scripts/sdd-workspace docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md
```

Then read the workspace `progress.md`, generate the Task 2.1 brief, record `BASE`, and dispatch the fresh cheaper-model implementer under mandatory TDD. Do not start Task 2.2 until Task 2.1 review is clean and the exact-bootstrap promotion seal has genuine human approval.
