# Is the first replay one case or the full three-case cohort?

Type: grilling
Status: resolved
Blocked by:

## Question

[How many v5 trials per case?](05-trials-per-case.md) locked three scored trials on each of BCVE-6124, BCFR-4963, and BCED-5432, and forbade an extra un-scored pilot or canary.

Do we generate and score one case's three trials first and only continue if that case is not already a Similarity-bar no-go, or do we run all nine scored trials before looking at go/no-go?

This is sequencing of the nine scored identities, not a tenth un-scored generate.

## Answer

The first replay is **Case-gated early stop**, not all nine Trials before the verdict.

Order: **BCVE-6124 → BCFR-4963 → BCED-5432**.

For each case, generate and score its three Trials. Evaluate Trial *n* before generating Trial *n+1* of the same case. Then:

- Similarity-bar no-go → stop. Do not generate later cases. That includes contamination on any Trial, a Case score miss after three score-eligible Trials, or closing the case without those three.
- Cost bar miss → continue. That can only become Go-with-caveat after later cases also clear the Similarity bar.

The first case's three Trials are official scored identities, not a canary. When a Trial may be closed with no score-eligible attempt is [When may a Trial be closed without a score-eligible attempt?](14-trial-close-without-score.md).

## Comments

- 2026-08-17: claimed. Grilling opened on sequencing of the nine scored Trial identities, not a tenth generate. Facts: [What numerical bar counts as similar enough to go?](04-similarity-bar.md) already fails the cohort on one weak case; remaining trials cannot rescue it. [How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md) — a Case score exists only after three score-eligible trials; do not pool a subset; contamination is any-trial non-zero and fails the case without a Case score; closing a case without three score-eligible trials means that case cannot clear the Similarity bar. [Is cost a go/no-go gate or only a diagnostic?](06-cost-as-gate.md) — a Cost bar miss is Go-with-caveat and cannot stop the cohort, because the other cases still have to clear the Similarity bar. [How many v5 trials per case?](05-trials-per-case.md) forbids an extra un-scored pilot or canary; the first case's three Trials are official scored identities. Dynamic-template-v5 BCIN-8194 repeat median is ~31m / 4 calls / 31,597 estimated, so six leftover Trials are about three hours if we keep generating after a no-go. golden-backtest-v1 `campaign.json` lists cases `BCVE-6124`, `BCFR-4963`, `BCED-5432` and stop gates are per-trial/input, not a cohort early-stop. Which case runs first is later.
- 2026-08-17: Q1 = case-gated early stop (option 1). Finish one case’s three scored Trials, or stop that case sooner if contamination is already non-zero or three score-eligible Trials cannot be produced. A Similarity-bar no-go stops the remaining cases. A Cost bar miss does not. Consequence of the contamination stop: evaluate Trial *n* before generating Trial *n+1* of the same case. Round 2 asks case order.
- 2026-08-17: Q2 = BCVE-6124 → BCFR-4963 → BCED-5432 (option 1). First case is adapter-typical. BCFR’s tight unsupported cap still saves BCED if it misses. Round 3 asks whether the stop rule is a glossary term.
- 2026-08-17: Q3 = Case-gated early stop (option 1). Order stays on this ticket. Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. Glossary: Case-gated early stop. Graduated [When may a Trial be closed without a score-eligible attempt?](14-trial-close-without-score.md). Resolved.
