# Handoff — causal diagnosis hardening

## Goal

Prevent customer and general diagnosis workflows from promoting current reproduction,
blame, nearby guards, linked repairs, or upgrade timing into unsupported regression,
root-cause, or causation-PR conclusions.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-26-causal-rca-hardening.md`
- Implemented: Stage 1 customer-defect classification and causal publish gate.
- Implemented: Stage 2 global `diagnosing-bugs` workflow and deprecated `diagnose` alias.
- Implemented: Stage 3 focused old-vs-new evaluation and static review artifacts.
- qa-skills branch: `codex/causal-rca-hardening-s1`
- global agents branch: `codex/causal-diagnosis-hardening-s2`
- qa-skills commit: `9eccaab84`; PR: https://github.com/xuyin_mstr/qa-skills/pull/789
- global agents commit: `4182ffe`; PR: https://github.com/snowshine0216/agents-config/pull/2

## Done (with evidence)

- [x] Customer skill uses independent `scopeDomain`, `changeStatus`, and aligned causal
  status values — evidence: 205 customer tests and 2,721 pre-push tests passing.
- [x] Current internal reproduction alone leaves product-code versus unsupported
  capability unresolved — evidence: classification regression tests and refined eval.
- [x] Established cause requires supported-vs-falsified discriminating evidence and an
  end-to-end persistence/output-consumer trace — evidence: causal validator tests.
- [x] Introducing PR requires proven regression, established cause, first-bad evidence,
  parent diff, deployment, propagation, and counterfactual evidence — evidence: causal
  validator tests.
- [x] Dry-run and live Jira publishing use the same causal preflight before credentials,
  attachment processing, or Jira I/O — evidence: publish tests and sanitized eval
  preflight exit 0.
- [x] General natural-language product issue, RCA, regression, and causation-PR requests
  route to global `diagnosing-bugs`; old `diagnose` is a user-invoked deprecated alias —
  evidence: frontmatter/content assertions and canonical quick validation.
- [x] Deprecated qa-skills `rca`, `rca-orchestrator`, and RCA writer roles have zero diff.
- [x] Customer old-vs-new: old 4/7, new 7/7; general old-vs-new: old 10/13,
  new 13/13. Both versions identify the fully proven control regression.

## Remaining

- [x] Human review of the two static eval viewers.
- [x] Commit/ship each repository separately; do not include evaluation
  workspaces or unrelated untracked files unless explicitly desired.
- [x] Retain the deprecated qa-skills RCA workflows unchanged; removal is outside this
  work.

## Deviations

- The approved plan assumed an internal reproduction could directly establish
  `product-code` scope. Evaluation showed this still overclaims when the supported
  contract is unknown, so both surfaces now fail closed to `unresolved` between
  `product-code` and `unsupported-capability` until authoritative contract evidence is
  present.
- Full `npm test` was attempted. It reported failures in
  `qa-browser-test`, `customer-defect-triage`, `qa-plan-orchestrator`, and
  `strategy-object-inventory`, then stopped producing output and was interrupted. The
  same failing files were run against a clean `origin/main` worktree and reproduced all
  13 failures, proving they are pre-existing. The complete customer skill suite is green.
- The generic skill validator rejects qa-skills' established frontmatter extensions and
  rejects `disable-model-invocation` on the deprecated alias. The canonical global skill
  validates; repository-specific and alias contracts are covered by focused assertions.
- Collaboration task notifications did not expose timing/token metrics, so benchmark
  files record them as unavailable/zero rather than estimating them.

## Awaiting human confirmation

- Customer review: `output/skill-evals/customer-defect-analysis-workspace/iteration-final/review.html`
- General review: `/Users/xuyin/.codex/skill-evals/diagnosing-bugs-workspace/iteration-final/review.html`

## Gotchas & landmines

- `skills/qa-wdio-author-workspace/` predates this task and remains untouched.
- `/Users/xuyin/.agents/skills/xlsx/scripts/office/__pycache__/` predates this task and
  remains untouched.
- Do not reintroduce `upgrade-regression` or `product-regression` as combined classes;
  scope and history are intentionally independent.

## Next action

Review the linked PRs and preserve the evidence gates when extending either diagnosis
workflow.
