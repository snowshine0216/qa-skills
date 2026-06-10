# MASTER-SPEC — qa-browser-test Phase 1, Plan B (parallel-safety contracts)

**Mode:** spec (N=1) — user supplied scope (Goals/Constraints) + design-doc pointers, not numbered
steps. Detected: **spec** mode — single feature, requirements shape, no `Run:`/`Step N`/file-path
plan. Authoring entry = Opus `superpowers:writing-plans`; brainstorming + grill pre-completed (⏭️).

**One-line intent:** land the four parallel-safety contracts (per-scenario `attempts/<gen>/`
ownership; `finding_id` re-key keeping `captured_at` as sort key + back-fill; fenced recovery
`close`+verify/generation; `flock` single-writer commit) as back-compatible primitives, independent
of Plan C's adapter/scheduler and of the MSTR capture.

## IN scope

| # | Item | Source |
|---|------|--------|
| 001 | qa-browser-test Plan B — parallel-safety contracts (C-Iso + C-Fence) | [items/001-spec.md](items/001-spec.md); R4 spec §6.2/§6.3/§7-step1; Plan B sibling line `…phase1-defect-detection.md:733` |

## OUT scope (not this run)

| Item | Why OUT | Owner |
|------|---------|-------|
| Per-lane sessions / Stage-5.5 preflight / round-robin scheduler / `--lanes N` | concurrency *driver*, not a safety contract | Plan C (§6.1) |
| Live capability adapter / real `ErrorSignal` from `playwright-cli console`+`network` | verification-findings / adapter concern; Plan B is explicitly independent of it | Plan C |
| MSTR T1 trace capture | time-sensitive capture task, not a contract | (separate) |
| C3 detection wiring, C2 probes in executor prompt | executor wiring | Plan C |
| C1 invariant oracle, in-place persistence probe | Phase 2 | §6.7/§6.8 |
| Eval harness / benchmarks adapter | eval | Plan D |
| `commitUnit` incrementalization | deferred (carry O(N²) note only) | future |
