# Handoff — Customer Defect Triage

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving the Stage 1→7 gates, human approvals, real outer-orchestrator evidence, and production model boundary.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md`.
- Just closed: **Stage 1 — Revised five-project source fidelity** ([PR #688](https://github.com/xuyin_mstr/qa-skills/pull/688), squashed into `codex/customer-defect-triage` as `031023039a9c321b83117abe76f615861ca794cd`).
- Exact reviewed Stage 1 candidate: `f50a8cc1fa902eff083e6cc6723b79bc869414d3`; its A1–A5/E1–E2 gate is green.
- Next: **Stage 2 — Comment consolidation and real outer-orchestrator evidence**.
  - Milestone: "Complete sanitized source evidence becomes provenance-bearing observations and deterministic triage states, while every model-dependent extraction pauses at a strict manifest/result/resume boundary and one real exact-commit authenticated-outer-orchestrator capture is independently approved."
- Remaining after that: Stage 3 — lifecycle replay; Stage 4 — owner research and calibrated proposals; Stage 5 — closed-defect knowledge synchronization; Stage 6 — service/dashboard/actions/delivery; Stage 7 — scheduling and rollout.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`).

## Design alteration required before Stage 2 implementation

The user supplied this requirement during Stage 1 closeout. It is authoritative input, but the design and implementation plan have not yet been amended:

- QE processing must not be inferred only from assignee/command history. If **any Jira comment author account ID exactly matches an account in the approved QE roster**, the issue must be marked `qeProcessed: true`.
- Comment bodies remain excluded. Retain only the evidence needed to prove the decision: issue key, author `accountId`, comment ID/timestamp, Jira/source revision, as-of cutoff, roster version/hash, matched roster identity, lifecycle generation, and derivation reason such as `roster_comment`.
- Use exact Jira `accountId`, never display name or email. Apply roster effective intervals/restrictions at the comment timestamp and fail closed on missing identity, stale roster approval, or equal-precedence conflict.
- Example acceptance case: `BCDA-10700` is currently a valid Stage 1 source issue with 16 comments and `membershipReason: not_triage_eligible`. Because a QE roster member commented, the later owner-processing projection must mark it QE processed, include it in QE-processed statistics, and display that status in the dashboard even though Stage 1 active-triage membership is false.
- Stage 2 must preserve comment-author identity/timestamp provenance so the later reducer can make this decision. Stage 4 must add comment-author roster matches to the raw pre-roster processor ledger and post-approval `processedBy`/statistics derivation. Stage 6 must expose the per-issue QE-processed state, reason/evidence, filters, and aggregate counts.
- Before code starts, amend the design and plan verification tables with tests for no roster comment, one roster comment, multiple roster comments, non-roster comments, effective-interval boundaries, missing account IDs, comment/assignee conflicts, and `BCDA-10700`-shaped evidence. Obtain plan approval after the amendment.

There is also a promotion-protocol design issue to resolve in the same amendment: Stage 2 currently requires the Stage 1 gate commit to equal current `HEAD`, but `stage-done` mandates a squash merge and an integration-branch handoff commit. Those operations necessarily produce descendant/different commit IDs. Define and test a recorded predecessor/seal or equivalent tree/evidence binding before using the Stage 2 entry gate; do not weaken it to an unbound historical gate.

## Branch + PR

- Current branch: `codex/customer-defect-triage`.
- Stage 1 PR: [#688](https://github.com/xuyin_mstr/qa-skills/pull/688) — merged.
- Stage 1 PR candidate: `f50a8cc1fa902eff083e6cc6723b79bc869414d3`.
- Integration squash: `031023039a9c321b83117abe76f615861ca794cd`.
- Next implementation branch, only after the design/plan amendment is approved: `codex/customer-defect-triage-s2`.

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

## Remaining (ordered)

- [ ] Amend the approved design and plan for the roster-comment QE-processing rule and for a squash/handoff-safe Stage 1→2 promotion binding. Use the repository plan template and get explicit approval before implementation.
- [ ] Add Stage 2 verification rows proving comment-author `accountId` and timestamp provenance survive sanitization and manifest/result/resume boundaries without retaining comment bodies.
- [ ] After approval, create `codex/customer-defect-triage-s2` from the integration branch and execute Stage 2 tasks sequentially with the prescribed subagent-driven/TDD workflow and cheaper implementation model.
- [ ] Carry the new reducer/statistics requirements into Stage 4 and the dashboard presentation/filter/count requirements into Stage 6; do not silently defer them when those stages begin.
- [ ] Address or deliberately schedule the Stage 1 P1 reliability items recorded under `Customer defect triage follow-ups` in `TODOS.md` before unattended Stage 7 rollout.

## Deviations

- Stage 1 required multiple explicitly authorized exceptional fix/re-review waves because review found load-bearing evidence-freshness, replay, and fail-closed field-binding defects. Every blocking finding was fixed test-first and re-reviewed before landing.
- The final full repository suite is green; the earlier handoff's load-timeout limitation did not recur.
- The final exact-candidate E1 retry initially returned a transient `fetch failed`; an immediate read-only retry succeeded with zero mismatches and unchanged candidate counts.
- Stage 1 evidence is bound to PR candidate `f50a8cc1`, while the mandatory squash created integration commit `03102303`. The required handoff commit advances integration again. This exposes the pre-existing Stage 2 exact-`HEAD` entry-contract incompatibility described above; it must be designed, not bypassed.

## Awaiting human confirmation

- none for Stage 1; the stage was explicitly confirmed and closed.
- The next session must present the amended design/plan for approval before Stage 2 code begins.

## Gotchas & landmines

- `not_triage_eligible` means the issue remains valid source data but does not satisfy the current active-triage predicate; it must not be discarded. The new `qeProcessed` signal is a separate downstream dimension.
- `BCDA-10700` is the acceptance example for comment-derived QE processing. Do not change Stage 1 membership semantics merely to make it processed.
- Keep `caseStatusCandidate`/`customfield_10128` deferred until a later explicit semantic decision.
- Keep Jira Integration and xuyin identities distinct; all identity comparisons use exact Jira `accountId`.
- Do not reuse the Stage 1 gate as if it were current integration `HEAD`; resolve the promotion binding first.
- Do not edit `docs/design/customer-defect-triage/stage-5-closed-knowledge-sync.md`; its SHA-256 must remain `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b`.
- Deferred P1s are explicit in `TODOS.md`: stale record pruning, Jira snapshot TOCTOU, rebuild serialization/temp-file uniqueness, operational I/O propagation, excluded-input accounting, and authenticated approval provenance.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills && test "$(git branch --show-current)" = "codex/customer-defect-triage" && git status --short --branch && sed -n '1,320p' docs/handoffs/2026-08-10-customer-defect-triage.md
```

Then amend the design and implementation plan for the two blocking next-stage contracts above. Do not create the Stage 2 branch or write Stage 2 code until the amended plan is approved.
