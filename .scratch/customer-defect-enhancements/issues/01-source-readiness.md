# Which existing evidence can support the enhancement plan, and what must be added?

Type: research
Label: `wayfinder:research`
Status: resolved
Assignee: source_readiness
Parent: ../map.md
Blocked by:

## Question

Compare the supplied v2 enhancement plan with this checkout, especially sections 1–7 and 9–12. Which gaps still exist, which cross-skill contracts can be reused, and which source/identity/completeness constraints block quantitative release/change/test analysis? Inspect code and prior handoffs, not live private customer records. Provide file:line citations, exact existing verification commands, and a requirement coverage inventory. Record facts separately from proposals and production availability that has not been measured.

## Answer

The current checkout still has the v2 plan foundation gaps; existing cross-skill contracts are reusable with explicit historical identity, source scope, and completeness adapters. Product release/change/test/exposure inventories remain unmeasured. See [Customer Defect Trends: source readiness and requirement coverage](../research/source-readiness.md).

Context: `research/customer-defect-source-readiness`, worktree `/tmp/customer-defect-source-readiness`; source authority was the parent checkout at `aa6d65759`. No code edits, live private-data calls, commits, or pushes. Verified report and source citation existence/line bounds. Dependency-free probes reproduced the calendar and first-Done ordering defects; focused Vitest invocation was blocked before test collection by missing local Vitest dependencies.
