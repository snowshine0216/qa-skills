# BCIN-8194 Stage 2 Eyeball Evidence

Captured on 2026-07-31 after the Stage 2 focused gate passed.

## Failure-state comparison

| Failure | Halt artifact | Failed step | Task terminal state | Blocking issue |
|---|---|---|---|---|
| Phase 0.5 UX preflight cannot authenticate | `halt_phase0_5.md` | `phase0_5 / phase_halt / failed` | `current_phase: phase_0_5_ux_preflight`, `overall_status: blocked` | Exact probe failure, such as `no window opened` |
| Phase 2.5 spine validation rejects the candidate | `halt_phase2_5.md` | `phase2_5 / phase_halt / failed` | `current_phase: phase_2_5_coverage_spine`, `overall_status: blocked` | Original `PHASE_2_5_INVALID_SPINE` explanation |
| Phase 7 refuses promotion | `halt_phase7.md` | `phase7 / phase_halt / failed` | `current_phase: phase_7_finalization`, `overall_status: blocked` | Original promotion-refusal explanation |

Each halt document names the feature, phase, blocked status, original reason,
blocking issues, and any phase-specific feedback. `task.json` also carries a
structured `terminal` record pointing at the halt artifact, while `run.json`
carries the corresponding structured `blocking_issues` row.

## Resume behavior

`OrchestratorSpawnSignal` is explicitly excluded from halt persistence, so a
normal agent-dispatch pause does not become a false failed phase. After a real
halt is repaired, successful phase completion removes that phase's active
terminal marker and blocking issues while retaining the Markdown halt artifact
as historical evidence.

## Coverage-model checks

- Renamed File/FTP collapse proposals resolve to one semantic fingerprint.
- The resolver retry prompt receives the exact stored verdict; a null rationale
  renders as `no rationale supplied` rather than invented evidence.
- `Data types` joins the canonical `data-type` taxonomy axis.
- A verified collapse requires a structured, quoted shared-path or
  common-oracle mechanism. Separate File and FTP privilege paths remain
  executable as independently evidenced singleton classes.

## Automated proof

```text
Test Files  55 passed (55)
Tests       671 passed (671)
```

The full repository gate also passed: 1,346 Vitest files / 16,468 tests,
12 isolation suites, 133 Bats tests, and 13 cleanup checks.
