# Skipped (with rationale)

## #7 — Per-subcategory phase4a generation

The improvement asks for restructuring phase4a to generate each subcategory independently. This would touch:
- The phase4a prompt structure (must change from monolithic to streaming/per-batch)
- Retry semantics in runPhase.mjs
- Validation gating (per-subcategory validation gates)
- Token aggregation across N subagent calls instead of 1

Unblock path: file a Jira ticket linking to this run; spec out the per-subcategory flow with prompt budget per subcategory, error recovery, and rollup contract.

## #8 — Investigate phase1 5.9-min runtime

The improvement notes phase1 runs 5.9 minutes for 12 output tokens. The suggestion is to add per-step instrumentation. Without running the failing path under instrumentation we cannot identify whether the time is in Jira fetch, Confluence fetch, deep_research_tavily fetch, or something else. Two pre-requisites:
1. Add per-step timing logs to phase1 runner
2. Re-run BCIN-7624 (or equivalent) under instrumentation

Unblock path: open a small ticket to add `console.time/console.timeEnd` around each phase1 step in runPhase.mjs:phase1 dispatch, then ship and re-measure.
