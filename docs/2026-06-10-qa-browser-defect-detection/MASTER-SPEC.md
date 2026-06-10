# MASTER-SPEC — qa-browser-test Phase 1 Defect Detection (Plan A)

**Mode:** plan
mode: plan
**Source:** `docs/superpowers/plans/2026-06-10-qa-browser-test-phase1-defect-detection.md` (verbatim copy at `items/001-plan.md`)
**Run dir:** `docs/2026-06-10-qa-browser-defect-detection/`

## Scope classification

| # | Item | Scope | Rationale |
|---|------|-------|-----------|
| 001 | qa-browser-test Phase 1 — Defect Detection Core (Plan A): 5 pure ESM modules + JSONL store, 6 TDD tasks | **IN** | Self-contained, fully-specified plan with exact code, file paths, run commands, and expected results. Zero dependencies on sibling Plans B/C/D. No browser, no parallelism. |

No OUT-scope items (single-task plan mode). `SKIPPED.md` is intentionally empty.

## Out of scope (by the plan's own design — not autodev skips)

These belong to sibling Phase-1 plans and are explicitly excluded here:
- Live capability adapter that records real `playwright-cli console`/`network` output (Plan C).
- Executor wiring, per-lane sessions, round-robin scheduler, Stage-5.5 preflight (Plan C).
- `finding_id` re-key, parallel-safety contracts, `flock` single-writer commit (Plan B).
- T1 trace-replay eval harness (Plan D).
- Stage-9 `--file-defects` path + defect-report dedup-at-triage.
