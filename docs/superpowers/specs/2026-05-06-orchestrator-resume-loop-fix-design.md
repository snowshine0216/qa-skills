# Orchestrator Resume-Loop Fix and Max-Attempts Guardrail

Date: 2026-05-06
Targets: improvements #1 and #9 from `output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md`

## Context

The `qa-plan-orchestrator` skill diverges on `--resume` after any spawn phase produces a draft. The BCDA-9155 run hit this and required two worktree-local patches in `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` and `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` plus an ad-hoc `_force_validate.mjs` script to break the loop. Both patches are diagnostic-quality (catch the symptom downstream), not architectural (eliminate the root cause). They must be replaced by a single source-of-truth fix before further runs.

The trace, taken from `output/qa-plan-orchestrator/BCDA-9155/problems_log.md` P5 and the cost report:

1. Agent produces `drafts/qa_plan_phaseX_r1.md`. The orchestrator process exits before post-validation runs (e.g., the operator interrupts, the bridge times out, the wrapper script returns).
2. Operator runs `--resume`. `loadState` calls `syncTaskDraftState` (`skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs:343`), which sees `r1.md` on disk and writes `task.phaseX_round = max(0, 1) = 1`.
3. `runSpawnPhase` calls `getNextPhaseRound(task, phaseId)` (`workflowState.mjs:315`), which returns `task.phaseX_round + 1 = 2`.
4. `resolvePhaseOutputFile` computes `qa_plan_phaseX_r2.md`. `runSingleAgent` checks for that file, finds nothing, throws `OrchestratorSpawnSignal`, and re-emits a `SPAWN_MANIFEST`.
5. Post-validation against `r1.md` is unreachable. Each subsequent `--resume` produces another zero-work attempt row in the cost report.

Root cause: `task.phaseX_round` is overloaded. `syncTaskDraftState` writes to it from disk discovery (= "highest draft on disk"), but `getNextPhaseRound` reads from it as if it meant "highest round whose post-validation completed" and returns `+1`. When an unvalidated draft sits on disk, the two readings collide.

Improvement #9 in the same report asks for a per-phase max-attempts ceiling so the loop cannot diverge silently even if the round-counter bug regresses.

## Goals

1. `--resume` after any spawn phase produces a draft must run post-validation against the existing draft, not respawn the agent.
2. The fix must be at the source (in `workflowState.mjs`), not at the consuming call sites.
3. Remove the worktree-local patches in `spawnAgents.mjs` and `runPhase.mjs` so they cannot mask future regressions of the same class.
4. Add a per-phase max-attempts guardrail that aborts cleanly with a pointer to this spec's likely-cause if it ever fires.
5. Cover the behavior with failing tests before implementation.

## Non-Goals

- Do not migrate existing in-flight `task.json` files. The BCDA-9155 run is complete; new runs start with both round counters at 0 and behave correctly.
- Do not address improvements #2 through #8 or #10. Each is a separate sub-project.
- Do not refactor `syncTaskDraftState`'s other responsibilities (`latest_draft_path` resolution, rerun-phase handling). Keep the diff minimal.
- Do not change the seven-phase workflow, the validators, or the prompt contracts.

## Round-Counter Invariant

After the fix, two task fields with disjoint write semantics:

| Field | Semantic | Written by | Read by |
|---|---|---|---|
| `task.phaseX_round` | highest round whose post-validation completed | `updateLatestDraftMetadata` (no change) | `getNextPhaseRound` |
| `task.phaseX_disk_round` | highest round whose draft file is present on disk | `syncTaskDraftState` (changed: writes to `disk_round`, leaves `round` alone) | `getNextPhaseRound` |

`getNextPhaseRound(task, phaseId)`:

- if `disk_round > round` → return `disk_round` (an unvalidated draft is sitting there; target it for post-validation)
- otherwise → return `round + 1` (spawn the next round)

Both fields default to 0 when missing. New runs start with both at 0. No migration for existing runs.

This eliminates the divergence at the source. With the invariant in place, the worktree-local patches in `spawnAgents.mjs:97-126` (`findEarlierRoundOutput`) and `runPhase.mjs:118-152` (`findHighestEarlierRoundDraft` plus the `seedOutputDraftCopy` reroute) become dead code and must be reverted in the same PR.

## Max-Attempts Guardrail

Belt-and-suspenders against future regressions of the same class:

- New field `task.phaseX_attempts`, default 0.
- `runSpawnPhase` increments `task.phaseX_attempts` at entry, after the early-return check for `PHASE_ALREADY_COMPLETE`.
- When the early-return branch fires (the phase has advanced past its gate), reset `task.phaseX_attempts = 0` so a future rerun starts fresh.
- After increment, if `task.phaseX_attempts > ceiling`, throw `OrchestratorMaxAttemptsError` with this message:

  > `Phase {phaseId} exceeded max attempts ({N}). This usually means the resume loop has diverged. See output/qa-plan-orchestrator/BCDA-9155/problems_log.md P5 and improvement_suggestions.md #1. Inspect drafts/ and task.json round counters before retrying.`

- Default ceiling: 5. Override via env `FQPO_PHASE_MAX_ATTEMPTS` (parsed as integer; non-positive values disable the guardrail).
- The error is fatal — let it propagate; do not catch in `runPhase.mjs`.

## Components

### `workflowState.mjs` — round-counter changes

- `syncTaskDraftState` (~line 343): change the per-phase loop body so it computes `discoveredRound` exactly as today but writes to `task[`${phaseId}_disk_round`]` rather than `task[`${phaseId}_round`]`. Use `Math.max(existingDiskRound, discoveredRound)` to preserve the monotonic-non-decreasing property. Do not modify `task.phaseX_round` from this function.
- `getNextPhaseRound` (~line 315): replace `current + 1` with the invariant above. Read both `phaseX_round` and `phaseX_disk_round` (both default to 0 via `Number(undefined || 0)`).
- `defaultTask` (~line 134): no change — missing fields default correctly.

### `runPhase.mjs` — guardrail and revert

- Revert the `findHighestEarlierRoundDraft` helper and the `seedOutputDraftCopy` change (~28 lines). After the revert, `seedOutputDraftCopy` returns to its pre-patch behavior: copy from `inputDraftPath` if `outputDraftPath` does not exist.
- `runSpawnPhase` (~line 497): add the guardrail. After the existing `isPhasePast` early-return block (lines 502-505), but before any phase-specific logic, increment `task.phaseX_attempts` and check the ceiling. Save state immediately after the increment so the count survives `OrchestratorSpawnSignal`.
- In the early-return branch (when `PHASE_ALREADY_COMPLETE` fires), reset `task.phaseX_attempts = 0` and save state so the next rerun starts fresh.
- Define `OrchestratorMaxAttemptsError` as a subclass of `Error` colocated with `runPhase.mjs` (or imported from a shared `errors.mjs` if one exists; otherwise inline). Do not extend `OrchestratorSpawnSignal` — the guardrail is a fatal error, not a respawn signal.

### `spawnAgents.mjs` — revert only

- Revert the `findEarlierRoundOutput` helper and its call site in `runSingleAgent` (~31 lines). After the revert, `runSingleAgent` returns to its pre-patch behavior: read existing output if ready, otherwise emit `SPAWN_MANIFEST` and throw `OrchestratorSpawnSignal`.

### Tests

Tests are written first, must fail against current code, and must pass after the implementation lands.

**Unit — `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`** (extends existing file)

- `getNextPhaseRound`:
  - `{phaseX_round: 0, phaseX_disk_round: 0}` → 1
  - `{phaseX_round: 0, phaseX_disk_round: 1}` → 1 (validate the disk draft first)
  - `{phaseX_round: 1, phaseX_disk_round: 1}` → 2
  - `{phaseX_round: 1, phaseX_disk_round: 0}` → 2 (legacy/edge: `round` ahead of `disk_round`; trust `round`)
  - missing fields default to 0 (one explicit case with empty `task`)
- `syncTaskDraftState`:
  - given a temp `runDir` with `drafts/qa_plan_phase4a_r1.md`, after sync `task.phase4a_disk_round === 1` and `task.phase4a_round` is unchanged from its prior value
  - the existing `Math.max` semantic is preserved on the new field (sync does not regress `disk_round`)

**Unit — guardrail in `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`** (extends existing file)

- 5 successive calls to `runSpawnPhase` for the same phase increment `task.phaseX_attempts` to 5 without throwing.
- The 6th call throws `OrchestratorMaxAttemptsError` with a message containing the phase id and the ceiling value.
- When the phase advances past its gate (`isPhasePast` returns true), the early-return branch resets `task.phaseX_attempts` to 0 and saves state.
- Setting `FQPO_PHASE_MAX_ATTEMPTS=2` lowers the ceiling so the 3rd call throws.
- Setting `FQPO_PHASE_MAX_ATTEMPTS=0` disables the guardrail (the 100th call still does not throw).

**Integration — `skills/qa-plan-orchestrator/scripts/test/resumeLoop.test.mjs` (new)**

- Build a temp `runDir` (via `mkdtempSync`) with `task.json` saying `phase4a_round = 0` (and no `phase4a_disk_round` field) and a real `drafts/qa_plan_phase4a_r1.md` containing a minimal draft that passes the relevant Phase 4a validators.
- Invoke the exported `runPhaseCli(['phase4a', 'TEST-0001', tmpRunDir])` from `runPhase.mjs:166` with `SPAWN_BRIDGE=orchestrator` set in the environment. With the fix in place, `runSingleAgent` short-circuits via `readExistingOutputIfReady` (the file already exists), no manifest is emitted, and `runPostValidation` runs against `r1.md`.
- Assert: `task.phase4a_round === 1` and `task.phase4a_disk_round === 1` after the call; no `qa_plan_phase4a_r2.md` exists; no `.orch-*-manifest.json` was written.

**Subprocess smoke — `skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs`** (extends existing file)

- Prepare the same fixture as the integration test in a tmp dir.
- `spawnSync(process.execPath, ['scripts/lib/runPhase.mjs', 'phase4a', 'TEST-0001', tmpRunDir], { cwd: SKILL_ROOT, env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })` — invoking `runPhase.mjs` directly exercises the `if (fileURLToPath(import.meta.url) === resolve(process.argv[1]))` main guard at line 1407.
- Assert exit code 0 and stdout contains the post-validation success log line for `phase4a`.

## Risks

- **Other consumers of `phaseX_round`.** A grep of the orchestrator scripts must confirm no other reader assumes the old semantic ("highest disk draft"). If any are found, they migrate to the new `disk_round` field in the same PR. Initial scan in this design phase flagged only `getNextPhaseRound` and `updateLatestDraftMetadata`; the implementation plan must verify exhaustively.
- **Reverting the worktree-local patches before the source fix lands.** TDD discipline requires the new tests to fail first; that means the patches must come out before the source fix goes in. To keep the working tree consistent, the implementation order is: (1) add failing tests, (2) revert patches (tests still fail), (3) apply source fix in `workflowState.mjs`, (4) add guardrail in `runPhase.mjs`, (5) tests pass.
- **Guardrail ceiling too low.** A legitimately-failing phase that retries on review feedback could brush the default ceiling of 5. Two mitigations: (a) the ceiling is configurable via env, (b) the error message tells operators exactly where to look. If the ceiling is hit during normal eval-harness runs after this lands, raise the default.

## Out of Scope

- Improvements #2 (Phase 0/2/7 token usage), #3 (`Explicit Exclusions` validator), #4 (camelCase product-name allow-list), #5 (Phase 3 table column count), #6 (jira-cli `.env` from worktree), #7 (Journey Synthesis Table preservation), #8 (Phase 4a per-subcategory cost), #10 (pre-flight Chrome / computer-use probes). Each is a separate sub-project.
- Migration of `task.phaseX_round` for in-flight runs — drop on the floor; new runs start clean.
- Refactoring `syncTaskDraftState`'s `latest_draft_path` resolution or rerun-phase handling.
