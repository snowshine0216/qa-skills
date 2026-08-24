# What does an honest simplified cost_report contain?

Type: grilling
Status: open
Blocked by: 01

## Question

This map requires one cost row per LLM call, no ghost comprehensive stages, and fail-closed Usage or parent-measured tokens on v5/5b children.

Given [What usage signals do v5/5b Grok inherit children emit today?](01-what-usage-signals-do-v5-inherit-children-emit.md), what does an honest `simplified` `cost_report.json` contain?

Resolve: authoritative token source (`## Usage` fail-closed, parent-measured envelope, or either-if-present); the surviving stage id when `phase_v5_analyze` aliases `evidence_analysis` and `phase_v5_draft` aliases `plan_generation`; whether a null-span estimated `phase4b` row is omitted or marked skipped/`n/a`; whether every phase2.5 resume halt is its own attempt row. Do not mix estimated ghost tokens into `totals`.

## Comments
