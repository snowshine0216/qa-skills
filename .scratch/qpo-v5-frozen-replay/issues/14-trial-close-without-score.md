# When may a Trial be closed without a score-eligible attempt?

Type: grilling
Status: resolved
Blocked by: 11

## Question

[Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md) treats closing a case without three score-eligible Trials as a Similarity-bar no-go and stops later cases. [How many v5 trials per case?](05-trials-per-case.md) says a failed generate is a new attempt under the same Trial, not a fourth identity. [How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md) forbids writing a missing Trial as 0 recall or 1.0 unsupported.

When may a Replay campaign Trial be closed with no score-eligible attempt, so Case-gated early stop treats that case as unable to clear the Similarity bar?

Options include: one failed generate or invalid evaluate; a fixed attempt cap per Trial; or only an operator close.

Do not add a tenth un-scored identity.

## Answer

A Replay campaign Trial may be closed with no score-eligible attempt only by an **Operator close**.

An Operator close is the operator's explicit, final statement that that Trial will receive no score-eligible attempt. The agent does not auto-close on a failed generate, an invalid evaluate, or an attempt cap. There is no recommended attempt budget and no tenth un-scored identity.

The operator may close anytime: before the first generate, during a nonterminal attempt, or after any not-score-eligible attempt. Silence, a pause, a crash, or a failed attempt is not a close. This ticket does not mint a receipt schema.

After an Operator close, that Trial gets no more attempts on this Replay campaign. Case-gated early stop treats the case as unable to clear the Similarity bar and stops later cases. A later harness fix is a new effort, not a quiet reopen. Do not write the missing Trial as 0 recall or 1.0 unsupported.

A failed generate or invalid evaluate remains a new attempt under the same Trial until the operator closes it.

## Comments

- 2026-08-17: claimed. Grilling opened on when a Replay campaign Trial may be closed with no score-eligible attempt. Facts: [How many v5 trials per case?](05-trials-per-case.md) and [How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md) already treat a failed generate or invalid evaluate as a new attempt under the same Trial, not a fourth identity and not a 0 / 1.0 row. [Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md) already treats closing a case without three score-eligible Trials as a Similarity-bar no-go and stops later cases; this ticket is only the close mechanism for one Trial. Score-eligible is `attemptEligibility.mjs`: non-canary, exact valid, reconciliation valid, complete semantic; canonical is the lowest numeric eligible attempt per case/lane/trial. Plan-quality has no `attempts_required` and no generate-retry cap. `operatorDecision.mjs` authorizes same-attempt resume, not abort. `campaignProjection.mjs` understands `attempt_terminal` but the campaign CLI does not emit it. [What may the Replay campaign declare for model policy and stop gates?](12-replay-campaign-model-policy.md) stores `per-trial-terminal` and no path executes it. golden-backtest-v1 measured canonicals already used a second attempt on BCVE-6124 trial 1 and BCED-5432 trial 1. Dynamic-template-v5 BCIN-8194 repeat median is ~31m / 4 calls. Closing one Trial empty makes a Case score impossible, so remaining Trials of that case cannot rescue. Do not add a tenth un-scored identity.
- 2026-08-17: Q1 = operator close only (option 3). The harness keeps minting a new attempt under the same Trial until one is score-eligible, or the operator closes that Trial. The agent does not auto-close on first fail or on an attempt cap. A failed generate or invalid evaluate stays a new attempt. Closing one Trial empty still makes a Case score impossible, so Case-gated early stop no-gos that case and later cases. Round 2 asks the earliest moment the operator may close.
- 2026-08-17: Q2 = anytime (option 1). The operator may close before the first generate, during a nonterminal attempt, or after any not-score-eligible attempt. Adapter or input failure does not have to produce a failed generate first. Round 3 asks what counts as the close act, and whether a recommended attempt budget exists beside that discretion.
- 2026-08-17: Q3 = explicit operator statement only (option 1). Silence, a pause, or a failed attempt is not a close. This ticket does not mint a receipt schema. Q4 = no recommended budget (option 1). Do not write a soft cap. Round 4 asks whether that close is final.
- 2026-08-17: Q5 = final (option 1). That Trial gets no more attempts on this Replay campaign. Case-gated early stop fires. A later harness fix is a new effort, not a quiet reopen. Round 5 asks whether this act is a glossary term.
- 2026-08-17: Q6 = Operator close (option 1). Confirmation asked before resolve.
- 2026-08-17: operator confirmed the lock. Glossary: Operator close. Graduated adapter invocation, reduced-generator evaluate seam, Trial command sequence, Replay campaign report, and go/no-go write-up tickets. Resolved.
