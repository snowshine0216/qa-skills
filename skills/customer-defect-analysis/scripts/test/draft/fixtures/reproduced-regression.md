# SAMPLE-1 — in-house inspect

## How to reproduce in-house

**Env:** `https://example.labs.microstrategy.com/MicroStrategyLibrary` (Tutorial, user `mstr1`).

**Object:** Sample crosstab (`0200173071462A2430EC59B688711A6A`), Shared Reports / SAMPLE.

1. Open the editor URL.
2. Resume Data Retrieval once if paused.
3. Positive control: drag a working header.
4. Perform the failing action.
5. Close with **Don’t Save**.

## Workaround

1. Drag Metric Names onto Columns **under** the column attribute.
2. Resize the metric-name header, not the group title.

If no path exists, say none and list what was tried.

## Classification and causal evidence

- Axes: `scopeDomain: product-code`; `changeStatus: proven-regression`; `causalStatus: established`.
- Conclusion: change history is `proven-regression`; causation is `established`.
- Expected contract evidence:
  - `requirements/supported-behavior.md`
- Observed facts:
  - `fact-1` The supported action fails on the first-bad build. — evidence: `comparisons/bad-build.txt`
- Hypotheses:
  - `hyp-1` [supported] PR 10 changes the persisted value. — evidence: `diff/pr-10.patch`
  - `hyp-2` [falsified] A settings change alters the value. — evidence: `tests/settings-control.txt`
- Discriminating tests:
  - `test-1` [hyp-1, hyp-2] Reverting PR 10 restores the value with settings unchanged. — evidence: `tests/revert-pr-10.txt`
- Mechanism:
  - `trigger` The user saves the changed value. — evidence: `comparisons/bad-build.txt`
  - `guard-business-logic` PR 10 selects the new serialization branch. — evidence: `diff/pr-10.patch`
  - `persistence-output-consumer` Reopen reads the changed persisted value. — evidence: `tests/reopen-output.txt`
- Candidate changes:
  - `introducing`: https://github.example/pr/10; merge-date: `2026-08-10`
    - first-bad-window: `comparisons/first-bad-window.md`; parent-diff: `diff/pr-10.patch`; deployment: `deployment/lineage.txt`; mechanism: `analysis/mechanism.md`; propagation: `tests/reopen-output.txt`; counterfactual: `tests/revert-pr-10.txt`
- Evidence gaps: none recorded.
