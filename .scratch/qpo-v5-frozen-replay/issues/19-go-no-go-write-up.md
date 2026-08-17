# Where is the go/no-go write-up filed and what sections does it carry?

Type: grilling
Status: resolved
Blocked by: 13, 17, 18

## Question

[How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md) already locked the standing disclosure and the claim list. A Case score or an Operator close can flip the verdict. Replacement-boundary responsibilities stay fog until scores land; this ticket must not invent that spec.

Where is the go / no-go / go-with-caveat write-up filed, and what sections does it carry besides that standing disclosure? What may it say when the verdict is an Operator close rather than a scored Case score miss?

Do not call the scores official golden-backtest-v1 scores, Current QPO scores, or unqualified official Plan-quality scores. Do not claim this map shipped the substitute.

## Answer

Tracked evidence file `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md`. One file, written once when the cohort verdict exists (after the last scored case, or immediately after a Similarity-bar no-go). An agent authors it from the official per-case block, `bars.json`, and the journal. The operator confirms. No new verb. Do not mint the file on this ticket.

Sections, in order:

1. Standing disclosure — the locked paragraph from [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md), once, first.
2. Verdict — exactly one of go / no-go / go-with-caveat, plus one line naming the gate and case that flipped it. Go-with-caveat must say savings were not demonstrated and the substitute should not be shipped for cost.
3. Per-case official scores — one row per configured case in `campaign.json` order: status, Case score or omitted, `similarity_bar`, `cost_bar`, vs `bars.json` floors / caps. After Case-gated early stop, later cases stay `not_run`.
4. Cost records — scored-attempt Cost records vs that case's maxima. Wall beside them, diagnostic only. Missing tokens omitted, never 0.
5. What this map did not do — did not ship the substitute; did not rerun Current QPO; did not recapture; these are not official golden-backtest-v1 rows.

Copy the official per-case numbers into the write-up so it stands alone. Cite `reports/preliminary.sha256` of the snapshot it read. Do not live-read `preliminary.md` later. No diagnostic appendix. Campaign-pooled `metrics` stay unofficial and out of this file.

Operator close or mid-case contamination: verdict is no-go; name the closed or contaminated Trial; omit the Case score; do not write 0 / 1.0; remaining ungenerated cases stay `not_run`; do not say a floor or cap was missed. A Case score miss: cite the official Case score vs the `bars.json` floor or cap. Do not use another verdict word.

Replacement-boundary is not in this file. On go / go-with-caveat, graduate a sibling ticket that files `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/replacement-boundary.md`. On no-go, clear that fog as not licensed.

No new glossary term. This ticket does not implement `report`, `bind`, `operator-close`, the evaluate seam, or the additive projector.

## Comments

- 2026-08-17: [How does the Replay campaign report a Case score and Cost records?](18-replay-campaign-report.md) resolved. Read Replay campaign `reports/preliminary.*` (per-case status, Case score or omitted, Cost records, `similarity_bar` / `cost_bar`). Do not treat campaign-pooled `metrics` as official. Do not live-read golden-backtest-v1; cite `bars.json` baselines. This ticket is unblocked.
- 2026-08-17: claimed. Grilling opened on where the go / no-go / go-with-caveat write-up is filed and what sections it carries besides the standing disclosure. Facts: [How does official vs analyst labeling apply on the Replay campaign?](13-official-vs-analyst-label.md) already locked the once-per-write-up disclosure and the claim / must-not-claim list. [How does the Replay campaign report a Case score and Cost records?](18-replay-campaign-report.md) already locked `report` to numbers plus per-case `similarity_bar` / `cost_bar`; verdict prose stays on this ticket. Official numbers are the additive per-case block in `output/plan-quality/dynamic-template-v5-replay/reports/preliminary.*`; comparison constants are `campaigns/dynamic-template-v5-replay/bars.json`. Campaign-pooled `metrics` are not official. [Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md) Case-gated early stop can produce a cohort no-go after one case (contamination, Case score miss, or Operator close). [When may a Trial be closed without a score-eligible attempt?](14-trial-close-without-score.md) Operator close means no Case score; do not write 0 / 1.0. [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) Go-with-caveat write-up must say savings were not demonstrated and the substitute should not be shipped for cost. Map Destination: if go, leave a replacement-boundary spec; map **Not yet specified** still holds that spec until scores land, so this ticket must not invent it. Precedent: Dynamic-template-v5 experiment write-up is tracked `docs/superpowers/plans/evidence/qpo-dynamic-template-v5/final-report.md` (analyst retention, not Plan-quality). Replay campaign reports live under the primary-checkout output tree and are not git. `.scratch/` holds the map and tickets. Handoffs are session state. This ticket specifies the filing contract; it does not implement `report`, `bind`, `operator-close`, the evaluate seam, or the additive projector, and it does not write a scored verdict now.
- 2026-08-17: Q1 = tracked evidence file `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/go-no-go.md`. Not `report`, not the campaign sibling, not the output tree, not scratch. Q2 = one file, written once when the cohort verdict exists (last scored case, or immediately after a Similarity-bar no-go). Q3 = agent authors from the official per-case block, `bars.json`, and the journal; operator confirms; no new verb. This ticket still does not write the scored file. Round 2 asks required sections, whether replacement-boundary lives in this file, and Operator-close wording.
- 2026-08-17: Q4 = standing disclosure first, then Verdict, Per-case official scores, Cost records, What this map did not do. No diagnostic appendix. Q5 = replacement-boundary is not in this file; on go / go-with-caveat graduate a sibling ticket for `docs/superpowers/plans/evidence/qpo-v5-frozen-replay/replacement-boundary.md`; on no-go clear that fog as not licensed. Q6 = Operator close and mid-case contamination are no-go with the closed or contaminated Trial named and the Case score omitted; a Case score miss cites the official Case score vs `bars.json`; no other verdict word; no 0 / 1.0. Round 3 asks whether this ticket mints a file, how the write-up binds to the report it read, and whether a glossary term is needed.
- 2026-08-17: Q7 = do not mint; later authoring session creates the file when the verdict exists. Q8 = copy official per-case numbers into the write-up and cite `reports/preliminary.sha256`; do not live-read `preliminary.md` later. Q9 = no new glossary term. Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. No new glossary term. File not minted. Resolved.
