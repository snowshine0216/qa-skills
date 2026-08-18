# How many v5 trials per case?

Type: grilling
Status: resolved
Blocked by:

## Question

How many Dynamic-template-v5 trials should each of BCVE-6124, BCFR-4963, and BCED-5432 receive before we compute the go/no-go?

The Current QPO pipeline baseline has three unified trials per case. Dynamic-template-v5's own BCIN-8194 record used three repeats after a pilot. One trial is cheaper; three is the only design that can speak to trial variance the way the baseline report does.

## Answer

Three scored trials per case. No extra un-scored pilot or canary.

A trial is a scored generate-and-evaluate identity. A failed generate is a new attempt under that same trial, not a fourth identity. Roll-up of the three scores is [How does a case score roll up when a case has more than one v5 trial?](10-case-score-aggregation.md). Whether those nine trials run one case first or as a full cohort is [Is the first replay one case or the full three-case cohort?](11-one-case-or-full-cohort.md).

## Comments

- 2026-08-17: claimed. Grilling opened on the scored trial count per case; facts pulled from golden-backtest-v1 `campaign.json` (`trials_required: 3`), `reportBuilder.mjs` trial-variance definition, per-attempt Golden recall in `reports/preliminary.json`, and the Dynamic-template-v5 BCIN-8194 pilot-then-three-repeats contract.
- 2026-08-17: operator agreed. Q1 = 3 scored trials per case. Q2 = no extra un-scored identity. Official within-case Golden-recall ranges (0.021–0.030) sit inside the 0.05 slack; the 3-count follows the golden-backtest-v1 contract and Dynamic-template-v5's own 7-point BCIN-8194 bounce, not a claim that Current QPO pipeline already exceeds the slack.
