# What Run-level usage contract replaces opus estimates?

Type: grilling
Status: open
Blocked by: 02

## Question

This map keeps the 2026-04-23 v1 rule: nested strategy-test `cost_report.json` stage rows stay timing-only. Parent `run_usage.json` stays the QBT token total. The improvement-suggester must read that total (and the Cost Summary), not the nested blob of zeros.

Given the findings in [What token fields can Grok inherit report into Run-level usage?](02-what-token-fields-can-grok-inherit-report.md), what is the operator-facing contract?

Resolve: which fields on per-unit `usage.json` are required; how `model` is taken from the dispatch receipt; what happens on `prompt_not_found` for the first member of a batch; whether a remaining `not_reported` / all-zero sidecar fails the run or only the suggester input; how `improvement-suggester` selects its cost source. Do not fill nested strategy-test stage rows from `run_usage.json`.

## Comments
