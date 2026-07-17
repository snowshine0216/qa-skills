---
title: Capability Matrix — Multi-Select and Report Authoring (fixture, fused)
type: domain
tags: [capability-matrix, advanced-sort, snapshot, accessibility, fixture]
source: qa-plan-orchestrator/fixture-fuse-incident
status: reviewed
---

FIXTURE reproducing the shape of the real 2026-07-15 incident (commit `d65b4497`): an LLM fuse
merged the hand-curated capability article with the narratives of unrelated QA features
(BCIN-8729 + BCIN-8038 + BCIN-8337), rewrote its `source:` to a run-derived value, and flipped
`status` to `reviewed` — which is HOW a machine-merged article bypassed review. This fixture
carries the same red flags: fused per-feature prose below the machine block, a run-derived
`source:`, and `status: reviewed` despite never having been operator-promoted.

## Capability matrix

```
id: xfunc-mode
values: quick-sort | rank-shortcut
axes: -
source: KB3 verified: 2026-07-13
```

## Unconfirmed

## Feature narrative: BCIN-8729 multi-select filter panel

This section should never exist in a hand-curated capability-matrix article — it is exactly
the kind of unrelated per-feature narrative the real incident fused in.

## Feature narrative: BCIN-8337 advanced sort column axis

Another unrelated feature narrative, fused in by the same incident, covering a completely
different QA plan's scope than this capability matrix's own legacy research.

## Sources

- KB3 — https://example.invalid/kb3 (verified 2026-07-13)
