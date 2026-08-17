# How does the Replay campaign report a Case score and Cost records?

Type: grilling
Status: resolved
Blocked by: 06, 10, 13, 16, 17

## Question

[How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md) locked the Case score as the official pooled fraction across three score-eligible trials. [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) locked the Cost record and Cost bar. [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md) locked eligibility-official on this campaign only.

How does `report` on Replay campaign `dynamic-template-v5-replay` emit those Case scores and Cost records so a go / no-go / go-with-caveat can read them? Where do the receipts live? What happens if a case has an Operator close and therefore no Case score?

Do not mix Replay rows into golden-backtest-v1 denominators. Do not write a missing Trial as 0 / 1.0.

## Answer

Same `report` verb on Replay campaign `dynamic-template-v5-replay`. Optional `--case`. No new verb. No sidecar receipts.

```
npm run eval:plan-quality -- report --campaign dynamic-template-v5-replay
npm run eval:plan-quality -- report --campaign dynamic-template-v5-replay --case <CASE>
```

Files stay `output/plan-quality/dynamic-template-v5-replay/reports/preliminary.{md,json,sha256}` and `reports/<CASE>/` for `--case`. Do not write golden-backtest-v1.

The official object is an additive per-case block, one row per configured case in `campaign.json` order. Status is completeness only: `scored` (three score-eligible trials), `incomplete` (started, fewer than three, no Operator close), `operator_closed` (any Trial on the case has journal `operator_closed`), `not_run` (no generate, no evaluate, no close). A Case score is written only on `scored`. Do not write a missing Trial as 0 recall or 1.0 unsupported. Cost records come from the bound `generator/run_report.json`: `llm_calls_total`, `llm_tokens_total` with `llm_tokens_source`; `wall_clock_ms` beside the pair; missing tokens omitted, never 0.

`similarity_bar` is `pass` or `fail` when a Case score exists, or earlier `fail` on contamination or Operator close. Omit it on `incomplete` and `not_run`. `cost_bar` is `pass` or `fail` only when three score-eligible Cost records exist: every trial ≤ that case's maxima, and every token total measured. A missing token total is `fail`, not 0. Omit `cost_bar` when fewer than three records exist and none has already exceeded or gone unmeasured. `cost_bar` may still be written when Similarity bar is not `pass` (diagnostic then). Verdict prose and the standing disclosure stay on [Where is the go/no-go write-up filed and what sections does it carry?](19-go-no-go-write-up.md).

The command succeeds even when the only signal is journal `operator_closed` (zero issued receipts). Campaign-pooled `metrics` stay in the file and are not official Replay campaign numbers. Markdown leads with the per-case official table; the existing Metrics section stays below, labeled diagnostic / not official.

Comparison constants live in `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/dynamic-template-v5-replay/bars.json` (published golden-backtest-v1 baselines, floors, caps, maxima, `contamination_max: 0`). Do not live-read golden-backtest-v1. Do not hardcode the Replay campaign id in `reportBuilder`. `report` emits the additive block when that file exists; if `model_policy.generator === "dynamic-template-v5"` and the file is missing or invalid, fail closed. golden-backtest-v1 has no file and keeps today's shape.

Minted: `bars.json`. This ticket does not implement the `report` additive path, `bind`, `operator-close`, the evaluate seam, or the additive projector. No new glossary term.

## Comments

- 2026-08-17: [What identities and commands run one Replay campaign Trial?](17-trial-command-sequence.md) resolved. Cost records read the bound `generator/run_report.json`. An Operator close is journal `operator_closed` on the Trial (no Case score). This ticket is unblocked.
- 2026-08-17: claimed. Grilling opened on how Replay campaign `report` emits Case scores and Cost records. Facts: `report` is already `npm run eval:plan-quality -- report --campaign <id>` with optional `--case`. It discovers `evaluations/.../issued-receipts.json`, classifies score-eligible / canonical, and writes `output/plan-quality/<id>/reports/preliminary.{md,json,sha256}` (or `reports/<CASE>/` for `--case`). `buildCampaignReport` emits one campaign-pooled `metrics` object (`golden_recall`, `unsupported_rate`, `contamination_count`, …). It does not emit per-case Case scores, does not read `generator/run_report.json`, and does not know `operator_closed`. Zero issued receipts throws `CAMPAIGN_REPORT: no reportable evaluation receipts`. A `--case` report after two score-eligible trials would still pool those two — [How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md) forbids that as a Case score. [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) Cost records are generate `run_report` `llm_calls_total` + `llm_tokens_total` with `llm_tokens_source`; missing tokens must not be written as 0. [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md) standing disclosure and the go / no-go / go-with-caveat write-up stay on [Where is the go/no-go write-up filed and what sections does it carry?](19-go-no-go-write-up.md). Do not implement `bind`, `operator-close`, the evaluate seam, or the additive projector on this ticket. Do not write golden-backtest-v1.
- 2026-08-17: Q1 = same `report` verb and `preliminary.*` tree; additive per-case Case score + Cost records; campaign-pooled `metrics` stay in the file and are not official. Q2 = include a case with status and omit the Case score; do not write 0 / 1.0; command succeeds even when the only signal is `operator_closed`. Q3 = numbers plus per-case `similarity_bar` / `cost_bar`; verdict prose stays on [Where is the go/no-go write-up filed and what sections does it carry?](19-go-no-go-write-up.md). Operator agreed all. Round 2 asks status vocabulary, when each bar bit may be written, and where the locked floors / caps / maxima live.
- 2026-08-17: Q4 = completeness status only (`scored` / `incomplete` / `operator_closed` / `not_run`); contamination and bar misses stay bar bits. Q5 = `similarity_bar` `pass`/`fail` when a Case score exists, or earlier `fail` on contamination or Operator close; omit on `incomplete` / `not_run`. `cost_bar` `pass`/`fail` only when three score-eligible Cost records exist; missing tokens are `fail` not `0`; omit `cost_bar` when fewer than three and none has already exceeded or gone unmeasured; `cost_bar` may still be written when Similarity bar is not `pass` (diagnostic). Q6 = sibling tracked file under `campaigns/dynamic-template-v5-replay/`; do not live-read golden-backtest-v1; do not hardcode the Replay campaign id in `reportBuilder`. Operator agreed all. Round 3 asks the file name and contents, whether this ticket mints it, how markdown keeps official numbers first, and whether a glossary term is needed.
- 2026-08-17: Q7 = `campaigns/dynamic-template-v5-replay/bars.json` with locked floors / caps / maxima (not ± 0.05 at read time); additive block when the file exists; fail closed if `model_policy.generator === "dynamic-template-v5"` and the file is missing or invalid. Q8 = mint `bars.json` on this ticket after lock; do not implement `report` / `bind` / `operator-close` / evaluate / projector. Q9 = markdown leads with the per-case official table; existing Metrics table stays below, labeled diagnostic / not official. Q10 = no new glossary term. Operator agreed all. Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. No new glossary term. Minted `bars.json`. Resolved.
