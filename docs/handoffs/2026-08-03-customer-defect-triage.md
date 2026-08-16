# Handoff — customer defect triage

## Goal

Implement the gated [customer defect triage roadmap](../design/customer-defect-triage/README.md): source-faithful Jira ingestion, provenance-aware triage, lifecycle tracking, assignee-first ownership evaluation, closed-defect knowledge sync, lifecycle-split Teams delivery, and scheduled rollout. Stage 8 remains an outline for support-follow-up investigation and safe reproduction.

## Stage status

- Roadmap: `docs/design/customer-defect-triage/README.md`
- Just closed: **Stage 1 — Customer Defect Data Fidelity** ([PR #613](https://github.com/xuyin_mstr/qa-skills/pull/613), squashed into `codex/customer-defect-triage` as `af18544f411d77ad61a18bac9718065cbcda1e3b`)
- Next: **Stage 2 — Comment Consolidation and Triage Evidence**
  - Milestone: "Convert complete sanitized Jira descriptions and comment histories into provenance-bearing observations, explicitly reconcile human/automation contradictions, and derive explainable reproduction and information states."
  - Plan: `docs/design/customer-defect-triage/stage-2-comment-consolidation.md`
- Remaining after that: Stages 3–7 core rollout; Stage 8 follow-up reproduction remains outline-only pending design discussion.
- Integration branch: `codex/customer-defect-triage` (worktree kept at `/Users/xuyin/.codex/worktrees/9418/qa-skills`)

## Branch + PR

- Current branch: `codex/customer-defect-triage`
- Stage 1 PR: #613 — merged
- Integration-to-base PR: none; open only after all core stages close.

## Environment & ports

- Node.js 22 or newer; repository dependencies are installed.
- Stage 2 entry check: `bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1`.
- Focused Stage 1 tests: `npx vitest run lib/jira/tests/client.test.mjs skills/customer-defect-triage/scripts/test/cli.test.mjs skills/customer-defect-triage/scripts/test/gate-writer.test.mjs skills/customer-defect-triage/scripts/test/gate.test.mjs skills/customer-defect-triage/scripts/test/jira-source.test.mjs skills/customer-defect-triage/scripts/test/source-record.test.mjs skills/customer-defect-triage/scripts/test/redact-sensitive.test.mjs skills/customer-defect-triage/scripts/test/reconcile.test.mjs`.
- Live Jira work requires `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN` through `lib/env.mjs`.
- Stage 2's model boundary will use `CUSTOMER_DEFECT_LLM_BASE_URL`, `CUSTOMER_DEFECT_LLM_API_KEY`, and `CUSTOMER_DEFECT_LLM_MODEL`; no secret belongs in Git.
- No server exists yet. The planned Stage 6 review server port is `4319`.

## Done (with evidence)

- [x] Roadmap index, seven detailed stage plans, and Stage 8 outline are tracked — evidence: `docs/design/customer-defect-triage/` in integration commit `af18544f`.
- [x] Complete Jira search/comment/changelog pagination, exact field resolution, normalized source records, recursive credential redaction, atomic persistence, reconciliation, and fail-closed stage gates are implemented — evidence: PR #613.
- [x] Full repository closeout suite passed before merge — evidence: 1,412 Vitest files / 17,017 tests, 12 intentional skips, isolation gate, 133 Bats checks, and 13 cleanup checks passed.
- [x] Focused Stage 1 suite passed on the merged integration commit — evidence: 8 files / 62 tests.
- [x] A1–A4 passed on the integration commit — evidence: `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/automated/`.
- [x] Live Jira reconciliation passed — evidence: six issues, zero missing, zero extra, zero metadata mismatches in `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/reconciliation.md`.
- [x] E1 approved by xuyin and the commit-bound gate validates green — evidence: `/Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/gate-result.json`.

## Remaining (ordered)

- [ ] Create `codex/customer-defect-triage-s2` from the current integration branch and execute the Stage 2 plan task by task using TDD.
- [ ] Close Stage 2 only after A1–A3 pass and E1 approves the chronological evidence report.
- [ ] Execute Stages 3–7 sequentially, closing every gate before entering the next stage.
- [ ] Discuss and write the detailed Stage 8 plan after the core rollout is stable.

## Deviations

- The original approved roadmap ended at Stage 7. Stage 8 was added as an outline only; its detailed behavior and thresholds remain intentionally undecided.
- The original design branch was split into integration branch `codex/customer-defect-triage` and Stage 1 branch `codex/customer-defect-triage-s1` before shipping.
- PR #613 was squash-merged, so the Stage 1 evidence and gate were regenerated against the resulting integration commit instead of retaining the pre-merge candidate SHA.
- Jira catalog names and type-qualified JQL references remain separate because the live API exposes different strings for those two purposes.
- The system `quick_validate.py` rejects repository-required `version` and `command` frontmatter. The repository dispatcher and tests remain authoritative.

## Awaiting human confirmation

- none

## Gotchas & landmines

- The Stage 1 gate lives under `QA_SKILLS_HOME`, not Git. It accepts the tested integration commit as `HEAD` or an ancestor; changing Stage 1 implementation code requires fresh evidence and a rewritten gate.
- Existing Jira callers still use `/rest/api/3/issue/search`; the customer-defect adapter exclusively uses token-paginated `/rest/api/3/search/jql`.
- Closure discovery requires changed-since results including Done issues plus direct refresh of tracked non-closed keys. An open-only query is insufficient.
- Never persist unsanitized Jira descriptions or comment bodies, and never send them to the model or Teams.
- Gamma AI and other app accounts must be classified through the reviewed Stage 2 identity policy; Jira `accountType: app` alone is not authoritative.
- A P1 item in `TODOS.md` requires bounded bulk hydration and rate-limit retry before Stage 7 scheduled rollout.
- The external qanalyst checkout contains unrelated user changes; do not edit or revert them.

## Next command to run

```bash
git switch -c codex/customer-defect-triage-s2
```
