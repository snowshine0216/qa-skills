# QA Plan Orchestrator — Cluster Fix Plans (2026-05-06)

**Source:** `output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md` and `problems_log.md` from the BCDA-9155 orchestrator run.

This index covers five cluster fix plans (C, D, E, F, G). Cluster A and B are tracked in separate specs (e.g., `2026-05-06-orchestrator-resume-loop-fix-design.md`).

## Plans in this batch

| File | Cluster | Subsystem | Severity |
|---|---|---|---|
| `2026-05-06-cluster-c-phase3-scenario-mapping-fix.md` | C | Phase 3 prompt + validator | significant |
| `2026-05-06-cluster-d-token-accounting-phase027-fix.md` | D | cost reporting | minor |
| `2026-05-06-cluster-e-worktree-env-and-preflight-fix.md` | E | infra / pre-flight | significant + minor |
| `2026-05-06-cluster-f-journey-synthesis-sync-fix.md` | F | cross-phase data sync | significant |
| `2026-05-06-cluster-g-phase4a-subcategory-timing.md` | G | performance instrumentation | significant |

## Recommended priority order

1. **Cluster F** — Journey Synthesis sync. Unblocks repeat advisories in 4b/5a/6 and saves wall-clock per run.
2. **Cluster C** — Phase 3 column count. Single-shot prompt+validator alignment; prevents a recurring Phase 3 retry.
3. **Cluster E.1** — worktree `.env` fallback. Removes Phase 0 cold-start blocker; trivial bash change.
4. **Cluster G** — Phase 4a per-subcategory timing. Instrumentation prerequisite for any further Phase 4a perf work.
5. **Cluster E.2** — pre-flight Chrome / computer-use probes (documentation-only).
6. **Cluster D** — Phase 0/2/7 usage blocks (cosmetic in cost report).

## Dependencies between plans

- None of the five plans depend on each other.
- Cluster G is a prerequisite for any future "split Phase 4a by subcategory" work; ship G before optimizing.
- Cluster F's strict-validation switch may force regeneration of in-flight benchmark fixtures committed with stale chains — coordinate with the fixture-staleness check.

## Hybrid plan template

Each cluster plan follows the same shape:

- **Executive summary** — problem, fix in one line, files touched, acceptance criteria, out of scope
- **Approaches considered** — A / B / C with pros/cons, recommendation, why
- **TDD step list** — RED / GREEN / REFACTOR steps with explicit test names and file:line targets
- **Regression coverage** — existing tests that must still pass; new tests added
- **Rollout** — order of edits, manual verification path

## How to execute

Hand any individual plan file to `superpowers:executing-plans` to implement that cluster. Each file is self-contained — no need to load the others.
