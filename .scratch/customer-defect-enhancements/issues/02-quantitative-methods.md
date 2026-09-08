# Which quantitative methods make the complete evidence chain defensible?

Type: research
Label: `wayfinder:research`
Status: resolved
Assignee: quantitative_methods
Parent: ../map.md
Blocked by:

## Question

Read the supplied AI Quality Paradox PDF and section 8 of the v2 plan. Identify transferable quantitative ideas and unsupported proxies. Research primary sources for defect escape metrics, relative churn, measurement validity and causal inference as needed. Recommend explicit units, formulas, temporal cohorts, denominators, uncertainty, and counterevidence for released features/changes → artifacts → applicable tests → customer outcomes → prevention. Include changes without known escapes, incomplete coverage, observation maturity, duplicate defect handling, multi-surface attribution, and prevention evaluation. Do not infer production rates from fixtures or the paper. Cite PDF pages and external primary sources.

## Answer

Resolved by quantitative_methods on 2026-09-07. [Quantitative methods for the customer-defect evidence chain](../research/quantitative-methods.md) defines release/change census including no-observed-escape changes, temporal identity, formulas and denominators for churn, behavioral/code/execution coverage, artifact revalidation, test/customer detection ratios, exposure, surface attribution, causal counterevidence and measurable prevention. Unknowns and observation maturity gate inference. The PDF is a source of hypotheses; no coefficients or product facts imported.

Research context: throwaway branch `research/customer-defect-quantitative-methods`, worktree `/tmp/customer-defect-quantitative-methods`, base `aa6d65759`. Report authored there then copied into the planning tracker; no commit or push. PDF extraction/render evidence under the primary checkout `output/customer-defect-trends/planning/2026-09-07/pdf/`. Visually inspected PDF pages 5, 11–12 and 27–29; primary-source browsing recorded in report. No live production measurement or software tests performed.
