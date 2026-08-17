# How does official vs analyst labeling apply on the Replay campaign?

Type: grilling
Status: resolved
Blocked by: 08

## Question

Plan-quality score eligibility on golden-backtest-v1 is official only for non-canary attempts with valid exact, valid reconciliation, and complete semantic archives. Dynamic-template-v5's BCIN-8194 compare is independently `unscored` / analyst retention until the 53-scenario control is human-approved (out of scope for this map).

The Replay campaign will score v5 plans through a reduced-generator evaluate seam that reuses the same Golden / defect judges but cannot satisfy Current QPO `phase_completeness` or `model_receipts`. Are those Replay campaign scores official Plan-quality scores, analyst-only, or a third label? What may a go / no-go / go-with-caveat write-up claim?

## Answer

Official only as Replay campaign scores. Not analyst-only. No new glossary term.

They enter the Replay campaign denominators and may flip go / no-go / go-with-caveat. They are not official golden-backtest-v1 rows, Current QPO scores, or unqualified official Plan-quality scores.

A go / no-go / go-with-caveat write-up must once (header or verdict preamble) say:

> These are Replay campaign official scores from the reduced-generator evaluate seam. They are not official golden-backtest-v1 rows. Current QPO `phase_completeness` and `model_receipts` were not required.

It may then claim: Replay campaign official scores / a Replay campaign Case score cleared or missed the Similarity bar; those rates compared to the golden-backtest-v1 official baselines; go / no-go / go-with-caveat as already defined; "Plan-quality score" only with the Replay campaign qualifier.

It must not claim: official golden-backtest-v1 scores; Current QPO scores, that Current QPO ran, or that `phase_completeness` / `model_receipts` passed; unqualified official Plan-quality scores; analyst-only / analyst retention; Replay rows inside golden-backtest-v1 denominators; that this map shipped the substitute.

Sharpen Replay campaign and Case score so official means eligibility-official on the campaign that owns the trials.

## Comments

- 2026-08-17: claimed. Grilling opened on what label Replay campaign scores may carry and what a go / no-go / go-with-caveat write-up may claim. Facts: two "official" meanings already exist. Plan-quality eligibility (`attemptEligibility.mjs`) is not a stored `official_score_status`; a row enters denominators when `reporting_role !== 'canary'` and exact + reconciliation + complete semantic archives are valid (`score_eligible` + `canonical`). README: `unscored` stays out of the denominator; `unscored_canary` never becomes the measured row. Dynamic-template-v5 `compare` is a different instrument: `official_score_status: 'unscored'` until the BCIN-8194 53-scenario control is human-approved (map Out of scope), and `score_status: 'analyst_only'` is gap-miner retention vs that control, not Golden / defect judges. [Can plan-quality evaluate score a v5-generated plan?](01-evaluate-score-v5-plan.md) — reduced-generator seam reuses those judges but cannot satisfy Current QPO `phase_completeness` (14 terminal `QPO_PHASE_ROWS`) or `model_receipts` (Sol/high orchestrator + child receipts); do not mint a fake `qpo-binding.json`. [Does the replay get its own plan-quality campaign identity?](08-replay-campaign-identity.md) isolates scores on Replay campaign `dynamic-template-v5-replay`; they are not golden-backtest-v1 measured rows. [How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md) already uses "official pooled" in the eligibility sense. [Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md) already calls the first case's three Trials official scored identities, not a canary. CONTEXT.md Plan-quality score Avoid: analyst retention, unofficial score. What a write-up may claim waits on the label.
- 2026-08-17: Q1 = official only as Replay campaign scores (option 3). They enter this campaign's denominators and may flip go / no-go / go-with-caveat. They must not be called official golden-backtest-v1 scores, Current QPO scores, or unqualified official Plan-quality scores. Not analyst-only (that is the BCIN-8194 gap-miner compare). Round 2 asks the write-up disclosure and whether this needs a new glossary term.
- 2026-08-17: Q2 = standing disclosure (option 2). Once in the write-up: Replay campaign official scores from the reduced-generator seam, not golden-backtest-v1 official rows; Current QPO `phase_completeness` and `model_receipts` were not required. Then the verdict may say go / no-go / go-with-caveat. Comparison to golden-backtest-v1 baselines stays allowed. Q3 = no new term (option 1). Sharpen Replay campaign and Case score so "official" is never unqualified. Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. No new glossary term. Resolved.
