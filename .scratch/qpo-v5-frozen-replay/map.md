# Dynamic-template-v5 frozen replay go/no-go

Label: `wayfinder:map`

## Destination

A locked go/no-go, after replaying Dynamic-template-v5 against the already-frozen golden-backtest-v1 evidence for BCVE-6124, BCFR-4963, and BCED-5432 and scoring those plans with the same Plan-quality score judges, on whether v5 may later become a Frozen-evidence substitute for the Current QPO pipeline. If go, leave a replacement-boundary spec. This map does not merge v5 into production.

## Notes

- Domain: `qa-plan-orchestrator`, plan-quality, Dynamic-template-v5. Use `CONTEXT.md` terms; do not say "dynamic workflow" for v5.
- Consult every session: `skills/qa-plan-orchestrator/benchmarks/plan-quality/README.md`, `skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/README.md`, `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md`, `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/README.md`.
- This effort **includes** the replay-and-score work. It does **not** ship the substitute.
- Baseline is the existing scored golden-backtest-v1 production trials. Do not rerun the Current QPO pipeline.
- No recapture. Mutable output stays under the primary checkout `output/` tree.
- Parent stays orchestrator. Code slices go to an `implementer`. HITL tickets use `/grilling` and `/domain-modeling`.
- Static-streamlined-v6 is out of scope.

## Decisions so far

- [Can plan-quality evaluate score a v5-generated plan?](issues/01-evaluate-score-v5-plan.md) — no in-place score; `evaluate` needs a Current QPO `qpo-binding.json`. Do not mint a fake binding. Need a new campaign identity plus a reduced-generator evaluate seam.
- [How do golden-backtest-v1 frozen inputs project into a v5 six-family snapshot?](issues/02-frozen-inputs-to-v5-snapshot.md) — project via the trial-manifest materializer; XF and BCFR Figma are holes; extra families drop; do not use primary `frozen-inputs/` (unredacted BCVE wiki) or trial `qpo/xf_audit.json`.
- [What cost and time denominators exist on the measured golden-backtest-v1 trials?](issues/03-baseline-cost-denominators.md) — nine measured attempts have exact calls (12–19) and wall clocks (~59m–2h 12m); tokens are estimated bytes (~80k–121k), never exact. Use `run_report` metrics, not `cost_report.json`.
- [What numerical bar counts as similar enough to go?](issues/04-similarity-bar.md) — per-case gates: contamination 0; Golden recall ≥ baseline − 0.05; unsupported rate ≤ baseline + 0.05. One weak case fails the cohort.
- [How many v5 trials per case?](issues/05-trials-per-case.md) — three scored trials per case; no extra un-scored pilot or canary.
- [Is cost a go/no-go gate or only a diagnostic?](issues/06-cost-as-gate.md) — not a no-go; miss the Cost bar after the Similarity bar clears → go-with-caveat. Every scored trial's generate calls and estimated tokens must be ≤ that case's measured max. Wall is diagnostic.
- [May this experiment change the recorded v5 harness?](issues/07-harness-change-policy.md) — adapter only; recorded generator and `prepare` defaults stay pinned; wrap or parameterize identity; XF/Figma placeholders stay on the adapter ticket.

## Not yet specified

- What the replacement-boundary spec names as retained vs replaceable responsibilities (coverage spine, XF audit, checkpoint, quality refactor) after this cohort is scored.
- How official vs analyst labeling applies once a reduced-generator evaluate seam exists.

## Out of scope

- Recapturing Jira, Confluence, GitHub, Figma, wiki, or XF for these three cases.
- Rerunning the Current QPO pipeline to manufacture a new baseline.
- Shipping Dynamic-template-v5 into production QPO as part of this map.
- Replacing live capture, checkpoint, or publishing.
- Reopening static-streamlined-v6 as a competing arm.
- Human-approving the BCIN-8194 53-scenario control as an official golden.
- Browser-executing the generated plans.
