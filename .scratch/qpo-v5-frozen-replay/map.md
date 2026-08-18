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
- [Does the replay get its own plan-quality campaign identity?](issues/08-replay-campaign-identity.md) — Replay campaign `dynamic-template-v5-replay` under `output/plan-quality/dynamic-template-v5-replay/`; pointer-share Frozen evidence, answer sets, and judges; mint journal, Trial identities, evaluations, reports, and a sibling `campaign.json`; do not write golden-backtest-v1.
- [How may the adapter satisfy v5 XF and BCFR Figma without recapture?](issues/09-xf-and-bcfr-figma-placeholders.md) — reuse matcher-visible Frozen evidence as-is; XF and BCFR Figma holes get a Lock witness (empty `xf_audit.json`; BCFR `figma_metadata` states the locked N/A reason only).
- [How does a case score roll up when a case has more than one v5 trial?](issues/10-case-score-aggregation.md) — Case score is the official pooled fraction across three score-eligible trials; no subset pool; no every-trial-must-clear.
- [Is the first replay one case or the full three-case cohort?](issues/11-one-case-or-full-cohort.md) — Case-gated early stop; BCVE-6124 then BCFR-4963 then BCED-5432; a Similarity-bar no-go stops later cases; a Cost bar miss does not.
- [What may the Replay campaign declare for model policy and stop gates?](issues/12-replay-campaign-model-policy.md) — recorded four-call policy (`generator: dynamic-template-v5`, `max_calls: 4`, analyze/draft required, review/refactor not, no model slug); `stop_gates` are `inputs-locked` and `per-trial-terminal` only.
- [How does official vs analyst labeling apply on the Replay campaign?](issues/13-official-vs-analyst-label.md) — official only as Replay campaign scores; standing disclosure; not analyst-only; no new term.
- [When may a Trial be closed without a score-eligible attempt?](issues/14-trial-close-without-score.md) — Operator close only; anytime; explicit; no attempt budget; final. Glossary: Operator close.
- [What is the Input adapter's invocation and output contract?](issues/15-adapter-invocation-contract.md) — standalone `--case` CLI; case-scoped Replay campaign `source-run/` plus receipt; parameterized `prepare --feature` / `--expected-source-sha`; no new term.
- [How does the reduced-generator evaluate seam bind a v5 plan?](issues/16-reduced-generator-evaluate-seam.md) — same `evaluate` verb on Replay campaign; Reduced-generator binding (`generator-binding.json`, `generator_bound` / `generator_completed`); substitute `generator_completeness` / `generator_receipts` via `verifyRun`, selected by `model_policy.generator`; sibling `campaign.json` minted.
- [What identities and commands run one Replay campaign Trial?](issues/17-trial-command-sequence.md) — recorded `next` / `complete` / `verify` then plan-quality `bind` / `evaluate`; `--trial-id` `replay-<CASE>-t<N>-a<M>`; snapshot under `trials/.../generator/`; Operator close is `operator-close` → `operator_closed`.
- [How does the Replay campaign report a Case score and Cost records?](issues/18-replay-campaign-report.md) — same `report` / `preliminary.*`; additive Case score + Cost records + bar bits; `bars.json` minted; Operator close omits Case score; no new term.
- [Where is the go/no-go write-up filed and what sections does it carry?](issues/19-go-no-go-write-up.md) — tracked `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md`; written once at verdict; standing disclosure then Verdict / per-case official scores / Cost records / what this map did not do; Operator close is no-go with no Case score; file not minted.

## Not yet specified

- What the replacement-boundary spec names as retained vs replaceable responsibilities (coverage spine, XF audit, checkpoint, quality refactor) after this cohort is scored. File that spec at `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/replacement-boundary.md` only on go / go-with-caveat. Do not put it in `go-no-go.md`. On no-go, clear this fog as not licensed.

## Out of scope

- Recapturing Jira, Confluence, GitHub, Figma, wiki, or XF for these three cases.
- Rerunning the Current QPO pipeline to manufacture a new baseline.
- Shipping Dynamic-template-v5 into production QPO as part of this map.
- Replacing live capture, checkpoint, or publishing.
- Reopening static-streamlined-v6 as a competing arm.
- Human-approving the BCIN-8194 53-scenario control as an official golden.
- Browser-executing the generated plans.
