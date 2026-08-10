# Handoff — Customer Defect Triage implementation

## Goal

Implement the approved [Customer Defect Triage Page Design](../superpowers/specs/2026-08-09-customer-defect-triage-page-design.md) through the test-first [implementation plan](../superpowers/plans/2026-08-09-customer-defect-triage-implementation.md), preserving strict Stage 1→7 gates, human approvals, real outer-orchestrator and rollout evidence, and the production model boundary.

## Stage status

- Planning gate: **approved by the user on 2026-08-09** after the complete Wayfinder #676–#685 map, per-stage subagent-driven execution, cheaper implementer models, and critical human-verification evidence were folded into the plan.
- Implementation: **not started**. This session changed only the implementation plan, this handoff, and the non-destructive historical-chain disposition.
- Next stage: **Stage 1 — Revised five-project source fidelity**.
- Stage 1 milestone, copied verbatim from the approved plan: **On one exact promoted commit, complete Jira search/comment/changelog hydration for only `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN` produces sanitized source-record v2 artifacts, atomically rebuilt projections, approved support-actor and Case Status dispositions, and a zero-mismatch live reconciliation.**
- Later stages remain strictly ordered: Stage 2 comment consolidation/real outer-orchestrator evidence; Stage 3 lifecycle/projections/outbox; Stage 4 real five-project owner research/freeze and roster approval; Stage 5 sealed-entry closed-defect sync; Stage 6 service/Jira commands/dashboard/delivery; Stage 7 hourly orchestration/completeness/retention/real cutover.

## Branch + PR

- Integration branch: `codex/customer-defect-triage`.
- Worktree: `/Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills`.
- Stage branches: `codex/customer-defect-triage-s1` through `codex/customer-defect-triage-s7`, merged into the integration branch only after each stage gate and `stage-done` closeout.
- PR: none; no push, PR, merge, runtime change, or implementation occurred in this planning/handoff session.

## Environment & ports

- Node.js: repository-supported 22.13–22.x or 23.4+; use the already configured environment.
- Planned internal service: unauthenticated `0.0.0.0:4319`; nothing is running yet.
- Durable output root: `${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/`.
- Live Jira work later requires `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN` through `lib/env.mjs`.
- Production code must never call a hosted model API or shell out to Codex/Claude. The authenticated outer orchestrator owns model execution.

## Done (with evidence)

- [x] Created the approved test-first implementation plan at `docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md` using the repository plan template.
- [x] Mapped every canonical Wayfinder decision #676–#685 from the design and roadmap coverage ledgers to owning tasks, blocking verification, and user-inspectable evidence.
- [x] Made `superpowers:subagent-driven-development` mandatory for every Stage 1–7 task: one SDD workspace/ledger, fresh implementer and reviewer per task, no parallel implementation, task and stage review loops, and a final whole-branch review.
- [x] Assigned explicit cheaper `gpt-5.6-terra` implementer models to every stage (`low` for mechanical work, `medium` for integration, `high` only for named concurrency/trust/rollout work); reserved `gpt-5.6-sol`/`high` for named critical reviews.
- [x] Added explicit candidate-customer-issue artifacts for Stage 1 E1: `candidate-customer-issues.json`, `candidate-customer-issues.md`, and `reconciliation.md`, with Jira sampling criteria and no raw customer text.
- [x] Added explicit Stage 6 dashboard captures for desktop/medium/mobile plus summary, review, stale, confirmed, corrected, and no-proposal states.
- [x] Added explicit Stage 6 assignment evidence showing eligible roster selection, pre/post Jira state, receipts, structured comment, and success only after Jira reread.
- [x] Added explicit actual Stage 7 Teams hourly, Teams daily, and Feishu daily canary receipts, rendered payloads, inclusion reconciliation, dedupe, redaction, and manifest hash binding.
- [x] Recorded the dangling Stage 1/2 chain disposition at `docs/design/customer-defect-triage/historical-stage-1-2-chain-disposition.md`: useful provenance/type behavior is preserved as regression input, superseded six-project behavior is not revived, and no commit/ref/history was moved or discarded.
- [x] Preserved the unchanged Stage 5 contract bytes. Expected and verified SHA-256: `63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b`.
- [x] Planning-artifact validation: seven stage headings, seven execution-method bindings, seven automated verification sections, seven eyeball sections, seven coverage maps, all #676–#685 IDs, all four critical evidence packs, clean placeholder scan, and clean diff whitespace.

## Remaining (ordered)

- [ ] Start the SDD workspace and retain one ledger for the whole approved plan.
- [ ] Create Stage 1 branch `codex/customer-defect-triage-s1`, run the plan's preflight, and execute Tasks 1.1–1.5 sequentially with fresh cheaper-model implementers and task reviewers.
- [ ] Capture and obtain Stage 1 A1–A5/E1–E2 approvals on one exact promoted commit, including the support-actor allowlist and Case Status disposition; retain `caseStatusCandidate` if the decision is deferred.
- [ ] Close Stage 1 with `stage-done`, merge its reviewed PR into the integration branch, and only then proceed through Stages 2–7 in order.
- [ ] At Stage 2 E2 capture a real authenticated outer-orchestrator dispatch/result/resume join; fixture-only evidence cannot authorize Stage 3.
- [ ] At Stage 4 perform real historical research across exactly the five included projects, freeze and approve the eligible QE roster, and preserve the raw pre-roster ledger.
- [ ] At Stage 5 validate the sealed predecessor override without editing `stage-5-closed-knowledge-sync.md`.
- [ ] At Stage 6 separately approve the recorded-operator directory and review the dashboard, rostered-QE assignment, recovery, and delivery evidence packs.
- [ ] At Stage 7 capture and separately approve actual shadow, canary, exercised rollback, and cutover evidence, including actual Teams/Feishu channel receipts.

## Deviations

- The historical chain `513405ba → ac43c1db → da6e218a → 3b799893 → 9522c489` was not cherry-picked or rewritten. Its useful source-shape/provenance behavior is planned as fresh red/green regression coverage; its six-project and obsolete dependency behavior is superseded by the approved revised contracts.
- Stage 5's contract remains byte-for-byte unchanged. The plan puts the predecessor preflight, deterministic Stage 1–4 closure, first-commit trailer/direct-parent rule, protected entry seal, and descendant validation in Stage 4/5 implementation surfaces.
- The `ship` skill was not used because this request is commit-only; its instructions explicitly exclude commit-only workflows. No version bump, changelog edit, push, or PR was appropriate.

## Awaiting human confirmation

- No planning decision remains open. The user approved this plan conditionally on complete Wayfinder and critical-evidence coverage; validation satisfied that condition.
- Future blocking implementation approvals are intentionally not pre-approved: Stage 1 support-actor and Case Status decisions, Stage 4 eligible-QE roster, Stage 6 recorded-operator directory, and Stage 7 shadow/canary/rollback/cutover.

## Gotchas & landmines

- Keep strict Stage 1→7 order. Historical Stage 1 v1 is non-authorizing evidence, and Stage 3 requires the complete revised Stage 2 A1–A4/E1–E2 gate.
- Scope is exactly `BCFR`, `BCED`, `BCDA`, `BCVE`, and `BCIN`; `BCEN` and `BHDE` remain excluded.
- Retain `caseStatusCandidate` unless the Stage 1 semantic approval explicitly changes it.
- Stage 4 research/freeze must be real and five-project; Stage 2 E2 and Stage 7 rollout must be real, not fixture/simulation substitutes.
- Do not conflate the Stage 4 eligible-assignee roster with the separately approved Stage 6 recorded-operator directory.
- Stage 5 exact-current-HEAD validation happens once at entry. Later Stage 5 commits validate the protected sealed anchor, first-parent relationship, and unchanged upstream closure so a valid multi-commit stage does not deadlock.
- The Stage 5 predecessor tests must cover missing, duplicate, replaced, amended, out-of-root, symlinked, hash-drifted, ancestry-rewritten, dirty-bound-path, and unregistered-reference cases plus a valid multi-commit path.
- Never call hosted model APIs or spawn Codex/Claude from production code.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/customer-defect-triage/qa-skills
test "$(git branch --show-current)" = "codex/customer-defect-triage"
/Users/xuyin/.codex/plugins/cache/openai-curated-remote/superpowers/6.2.0/skills/subagent-driven-development/scripts/sdd-workspace docs/superpowers/plans/2026-08-09-customer-defect-triage-implementation.md
```

Then use the created ledger to dispatch only Stage 1 Task 1.1 with a fresh explicit `gpt-5.6-terra` implementer at the model/effort level specified by the plan.
