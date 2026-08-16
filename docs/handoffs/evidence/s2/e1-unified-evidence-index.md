# Stage 2 E1 — unified evidence indexes

Reviewed source:
`skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/review/README.md`.

| Case | Jira cutoff | GitHub search rows | Design | Figma | Wiki | XF | Extra search |
|---|---|---:|---|---|---|---|---|
| BCVE-6124 | `2026-06-26T03:46:01.689Z` | 60 | Frozen | Frozen, 6 views | Frozen | Frozen | Supplemental + deep frozen |
| BCFR-4963 | `2026-07-14T08:00:51.486Z` | 8 | Frozen | N/A: `No approved Figma design exists for BCFR-4963.` | Frozen | Frozen | Supplemental frozen; deep N/A |
| BCED-5432 | `2026-07-10T02:23:11.442Z` | 11 | Frozen | Frozen, 6 views | Frozen | Frozen | Supplemental frozen; deep N/A |

The review index records each frozen runtime output digest and every N/A reason.
The three GitHub key-set digests are respectively
`5854e4cc47c2ea150affa2c1380c7b315f936c1370ca17f21510a89f58d38eff`,
`fff10c5aeded1df1357c7bee024ac24edc50394ffd2a41b50ed52350fd6d30ab`,
and `c015a0ff69eac8e91d653708d61a7f14f75d7957953cf78ecae363447f27a80a`.
The focused Jira/GitHub tests passed 28/28 and enforce equality with Jira's
eligible Feature/Story/Task key projection, including terminal zero-match rows.

No canary or measured trial was created during this review.
