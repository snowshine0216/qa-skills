# Orchestrator Resume-Loop Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the worktree-local resume-loop band-aids with a source-of-truth fix in `workflowState.mjs`, then add a per-phase max-attempts guardrail so future regressions of the same class fail loudly.

**Architecture:** Split `task.phaseX_round` into two disjoint fields. `phaseX_round` keeps its existing semantic ("highest validated round," written only by `updateLatestDraftMetadata`). New `phaseX_disk_round` holds the highest draft round on disk (written only by `syncTaskDraftState`). `getNextPhaseRound` consults both: if an unvalidated draft sits on disk, target it for post-validation; otherwise spawn the next round. The two worktree-local downstream patches in `spawnAgents.mjs` and `runPhase.mjs` revert in the same PR. The max-attempts guardrail tracks `task.phaseX_attempts`, increments at every `runSpawnPhase` entry, and throws `OrchestratorMaxAttemptsError` past a default ceiling of 5 (overridable via `FQPO_PHASE_MAX_ATTEMPTS`).

**Tech Stack:** Node.js 22 (ESM), vitest, native `fetch`. No new dependencies.

**Spec:** [docs/superpowers/specs/2026-05-06-orchestrator-resume-loop-fix-design.md](../specs/2026-05-06-orchestrator-resume-loop-fix-design.md)

---

## Context for the implementer

You are landing two improvements (#1 and #9) from `output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md`. The bug being fixed is described in detail in `output/qa-plan-orchestrator/BCDA-9155/problems_log.md` P5 — read it once before starting if you want the full story.

The orchestrator uses `task.phaseX_round` for two contradictory readings: `syncTaskDraftState` writes "highest disk draft" into it, but `getNextPhaseRound` reads it as "highest validated round" and returns `+1`. When a draft exists on disk that hasn't been post-validated yet, the two readings collide and the round counter skips ahead one — every subsequent `--resume` looks for a phantom next-round file and re-emits a spawn manifest instead of post-validating the on-disk draft.

Two worktree-local patches were applied during the BCDA-9155 run to break the loop (visible in `git diff` against `main`):
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` — added `findEarlierRoundOutput` helper and a fallback in `runSingleAgent` (lines 97-132 in the patched file).
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — added `findHighestEarlierRoundDraft` helper and rerouted `seedOutputDraftCopy` to prefer same-phase earlier-round drafts (lines 117-151 in the patched file).

These are diagnostic-quality (catch the symptom downstream); the root-cause fix in `workflowState.mjs` makes them dead code, and you must revert both as part of this PR.

The vitest config at `vitest.config.js` excludes `.claude/worktrees/**` relative to the cwd. Tests run from this worktree's root (`pwd` should match the worktree path) pick up the test files normally because the relative paths inside the worktree don't contain `.claude/worktrees/`. Use `npm run test:vitest -- <file>` or `npx vitest run <file>` to scope a single file.

After every code change, the consumers below MUST still hold:
- `workflowState.mjs:333` (`updateLatestDraftMetadata`) — writes `phaseX_round` from a validated draft filename. Unchanged.
- `promptBuilders.mjs:329` (`prependRoundFeedback`) — reads `phaseX_round > 0` to decide if prior-round feedback exists. Semantically still correct under the new invariant (validated count > 0 means a real prior round produced feedback).
- `qaPlanValidators.mjs:1302` (`validateRoundProgression`) — reads `phaseX_round` as `priorRound`. Runs BEFORE `updateLatestDraftMetadata`, so on the first validation of round 1, `priorRound = 0` and `producedRound = 1`; the existing checks pass under the new invariant.
- `runPhase.mjs:1004` (`resolvePreviousDraftPath` fallback) — reads previous phase's `_round` to construct a fallback draft path. Previous phase is fully complete (its `_round` reflects validated truth), so this is fine.
- `costHookBridge.mjs:12` (`completedRounds`) — needs an update so unvalidated drafts still get cost-recorded (Task 3).

---

## File Map

**Modify (source):**
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` — `defaultTask`, `syncTaskDraftState`, `getNextPhaseRound`
- `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs` — `completedRounds`
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` — REVERT the worktree-local patch
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — REVERT the worktree-local `seedOutputDraftCopy` patch + `findHighestEarlierRoundDraft` helper; ADD max-attempts guardrail in `runSpawnPhase`; ADD `OrchestratorMaxAttemptsError` class

**Modify (tests):**
- `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs` — update existing IRON RULE tests for new invariant; add `getNextPhaseRound` tests; add `defaultTask` shape test
- `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs` — add max-attempts guardrail tests
- `skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs` — add resume-scenario smoke test

**Create:**
- `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs` — small test for `completedRounds`
- `skills/qa-plan-orchestrator/scripts/test/resumeLoop.test.mjs` — integration test for the resume scenario

---

## Task 1: Round-counter invariant — failing tests

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`

This task writes failing tests that pin down the new invariant. After this task runs, the existing IRON RULE tests are also updated to assert against the new field; they currently pass under the buggy code and must FAIL after the source change to prove the new behavior is what's being tested.

- [ ] **Step 1: Update the existing IRON RULE tests to assert on `_disk_round`**

In `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`, replace the body of three existing tests so they assert the new invariant. Find each `it(...)` block by its title and update.

Replace the `it('elevates task.phase5a_round when NOT rerun (REGRESSION — IRON RULE)', ...)` block (currently around lines 78-89) with:

```javascript
  it('elevates task.phase5a_disk_round when NOT rerun; leaves phase5a_round untouched', async () => {
    // Filesystem has r5; task has round = 3 (validated count, set by updateLatestDraftMetadata).
    // After the resume-loop fix, sync writes to disk_round, never touches phase5a_round.
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: '',
    }
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_disk_round).toBe(5)
    expect(task.phase5a_round).toBe(3) // unchanged — validated count not touched by sync
  })
```

Replace the `it('preserves task.phase5a_round when rerun_active_for_phase === "phase5a" (no inflation)', ...)` block (currently around lines 63-76) with:

```javascript
  it('preserves both phase5a_round and phase5a_disk_round when rerun_active_for_phase === "phase5a"', async () => {
    // Rerun guard preserves the orchestrator-set state for the active rerun phase.
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: 'phase5a',
    }
    await syncTaskDraftState(task, runDir)
    // phase5a_round is never written by sync (always preserved); disk_round is preserved by the rerun guard.
    expect(task.phase5a_round).toBe(3)
    expect(task.phase5a_disk_round).toBe(0) // default — guard skipped the write
  })
```

Replace the `it('adopts filesystem value on initial run when task[key] is undefined', ...)` block (currently around lines 121-127) with:

```javascript
  it('adopts filesystem disk_round on initial run; phase5a_round stays at default 0', async () => {
    writeDraftFile(runDir, 'phase5a', 2)
    const task = { ...defaultTask('FEAT-1', 'run-1') }
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_disk_round).toBe(2)
    expect(task.phase5a_round).toBe(0) // unchanged from default
  })
```

Replace the `it('still elevates phase5a_round when rerun is active for a DIFFERENT phase (phase5b)', ...)` block (currently around lines 129-140) with:

```javascript
  it('still elevates phase5a_disk_round when rerun is active for a DIFFERENT phase (phase5b)', async () => {
    writeDraftFile(runDir, 'phase5a', 5)
    const task = {
      ...defaultTask('FEAT-1', 'run-1'),
      phase5a_round: 3,
      rerun_active_for_phase: 'phase5b', // rerun is for 5b, NOT 5a
    }
    await syncTaskDraftState(task, runDir)
    expect(task.phase5a_disk_round).toBe(5)
    expect(task.phase5a_round).toBe(3) // unchanged
  })
```

Leave the two `latest_draft_path` tests (lines 91-104 and 106-119) unchanged — that flow is not affected by this fix.

- [ ] **Step 2: Add `getNextPhaseRound` test cases as a new `describe` block**

At the end of the `describe('syncTaskDraftState — rerun guard (Gap #3)', ...)` block (after the closing `})`), add a new import line near the top of the file and a new `describe` block.

Update the import block at the top:

```javascript
import {
  syncTaskDraftState,
  defaultTask,
  defaultRun,
  appendAdvisory,
  appendBypassAuditLog,
  classifyReportState,
  saveState,
  getNextPhaseRound,
} from '../lib/workflowState.mjs'
```

Append this new describe block after the `syncTaskDraftState — rerun guard` block:

```javascript
describe('getNextPhaseRound — round-counter invariant', () => {
  it('returns 1 when both round and disk_round are 0', () => {
    const task = { phase4a_round: 0, phase4a_disk_round: 0 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(1)
  })

  it('returns disk_round when disk_round > round (unvalidated draft on disk)', () => {
    const task = { phase4a_round: 0, phase4a_disk_round: 1 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(1)
  })

  it('returns round + 1 when disk_round equals round (need to spawn next)', () => {
    const task = { phase4a_round: 1, phase4a_disk_round: 1 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(2)
  })

  it('returns round + 1 when disk_round < round (legacy/edge: trust validated)', () => {
    const task = { phase4a_round: 1, phase4a_disk_round: 0 }
    expect(getNextPhaseRound(task, 'phase4a')).toBe(2)
  })

  it('treats missing fields as 0 (returns 1 for empty task)', () => {
    expect(getNextPhaseRound({}, 'phase4a')).toBe(1)
  })
})

describe('defaultTask — disk_round fields', () => {
  it('initializes phaseX_disk_round to 0 for every round-tracked phase', () => {
    const task = defaultTask('FEAT-1', 'run-1')
    expect(task.phase4a_disk_round).toBe(0)
    expect(task.phase4b_disk_round).toBe(0)
    expect(task.phase5a_disk_round).toBe(0)
    expect(task.phase5b_disk_round).toBe(0)
    expect(task.phase6_disk_round).toBe(0)
  })
})
```

- [ ] **Step 3: Run the tests and verify they FAIL**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`

Expected: tests in the new `describe('getNextPhaseRound — round-counter invariant')` block FAIL with assertions about `phase4a_disk_round` being undefined (because the field doesn't exist yet) and `getNextPhaseRound` returning the wrong number for the disk-greater-than-round case. Tests in the rewritten `syncTaskDraftState` block FAIL with `phase5a_disk_round` undefined. The `defaultTask` test FAILS because `phaseX_disk_round` is not yet in `defaultTask`.

If any of those tests PASS at this point, you've made an error in the test setup — re-read the spec section "Round-Counter Invariant" and check the assertions.

- [ ] **Step 4: Commit the failing tests**

```bash
git add skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs
git commit -m "test(qa-plan-orchestrator): pin round-counter invariant for resume-loop fix

Updates IRON RULE tests so syncTaskDraftState assertions target the new
phaseX_disk_round field. Adds getNextPhaseRound cases covering the four
disk/round combinations plus a missing-fields default. Adds defaultTask
shape test for disk_round initializers. Tests fail until workflowState.mjs
implements the invariant."
```

---

## Task 2: Round-counter invariant — implementation

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs:134-174` (defaultTask), `:315-319` (getNextPhaseRound), `:343-375` (syncTaskDraftState)

- [ ] **Step 1: Add `phaseX_disk_round` initializers to `defaultTask`**

In `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs`, find the `defaultTask` function (line 134). Locate the existing `phaseX_round: 0` block (lines 164-168) and add five new lines immediately below it:

```javascript
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    phase4a_disk_round: 0,
    phase4b_disk_round: 0,
    phase5a_disk_round: 0,
    phase5b_disk_round: 0,
    phase6_disk_round: 0,
    return_to_phase: null,
```

- [ ] **Step 2: Update `getNextPhaseRound` to consult both fields**

Replace the existing function (line 315):

```javascript
export function getNextPhaseRound(task, phaseId) {
  const key = `${phaseId}_round`;
  const current = Number(task?.[key] || 0);
  return current + 1;
}
```

With:

```javascript
export function getNextPhaseRound(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0);
  const diskRound = Number(task?.[`${phaseId}_disk_round`] || 0);
  // If an unvalidated draft is sitting on disk (disk_round ahead of validated
  // round), target it for post-validation. Otherwise spawn the next round.
  if (diskRound > round) return diskRound;
  return round + 1;
}
```

- [ ] **Step 3: Update `syncTaskDraftState` to write to `disk_round` instead of `round`**

Find the per-phase loop in `syncTaskDraftState` (around line 348). Replace:

```javascript
  for (const phaseId of ROUND_TRACKED_PHASES) {
    if (rerunPhase && rerunPhase === phaseId) continue; // preserve orchestrator-set round during active rerun
    const key = `${phaseId}_round`;
    const existingRound = Number(task?.[key] || 0);
    const discoveredRound = draftsByPhase.get(phaseId)?.round || 0;
    task[key] = Math.max(existingRound, discoveredRound);
  }
```

With:

```javascript
  for (const phaseId of ROUND_TRACKED_PHASES) {
    if (rerunPhase && rerunPhase === phaseId) continue; // preserve orchestrator-set state during active rerun
    const key = `${phaseId}_disk_round`;
    const existingDiskRound = Number(task?.[key] || 0);
    const discoveredRound = draftsByPhase.get(phaseId)?.round || 0;
    task[key] = Math.max(existingDiskRound, discoveredRound);
  }
```

The change is two lines: the field name (`_round` → `_disk_round`) and the local variable rename (`existingRound` → `existingDiskRound`). All other logic — the rerun guard, the `Math.max` semantic, the `latest_draft_path` block below — stays identical.

- [ ] **Step 4: Run the workflowState tests and verify they PASS**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`

Expected: all tests pass. Specifically:
- `getNextPhaseRound — round-counter invariant`: 5/5 pass
- `defaultTask — disk_round fields`: 1/1 pass
- `syncTaskDraftState — rerun guard (Gap #3)`: 6/6 pass (the four rewritten + the two unchanged)

If any test fails, do NOT proceed — re-read the spec, compare your changes to the expected behavior in Task 1's test code blocks, and fix.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs
git commit -m "fix(qa-plan-orchestrator): split phaseX_round into validated + disk fields

syncTaskDraftState now writes to phaseX_disk_round instead of overloading
phaseX_round. getNextPhaseRound returns disk_round when an unvalidated
draft is sitting on disk (--resume case), otherwise round + 1.

Fixes the orchestrator-bridge resume loop documented as improvement #1
in output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md and
problems_log.md P5."
```

---

## Task 3: Cost-hook completedRounds — keep cost recording accurate

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs:11-15`

Without this update, an unvalidated draft on disk would not appear in cost reporting because `completedRounds` would only count up to `phaseX_round` (validated count). This task keeps the cost accounting consistent with the new invariant.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { buildCostStageEntries } from '../lib/costHookBridge.mjs'

// completedRounds is internal; test it via buildCostStageEntries which iterates over its output.
// This task asserts the invariant via the only exported consumer.

describe('costHookBridge — disk_round inclusion', () => {
  it('records a cost entry for an unvalidated draft (disk_round > round)', () => {
    const task = {
      phase4a_round: 0,
      phase4a_disk_round: 1,
    }
    const entries = buildCostStageEntries({
      phaseId: 'phase4a',
      task,
      featureId: 'TEST-1',
      requestedSourceFamilies: [],
      researchTopics: [],
    })
    // At least one entry per round 1..max(round, disk_round, 1)
    const phase4aEntries = entries.filter((e) => e.stage === 'phase4a')
    expect(phase4aEntries.some((e) => e.attempt === 1)).toBe(true)
  })

  it('records entries for both validated and unvalidated rounds when round=2, disk_round=3', () => {
    const task = {
      phase4a_round: 2,
      phase4a_disk_round: 3,
    }
    const entries = buildCostStageEntries({
      phaseId: 'phase4a',
      task,
      featureId: 'TEST-1',
      requestedSourceFamilies: [],
      researchTopics: [],
    })
    const phase4aAttempts = entries.filter((e) => e.stage === 'phase4a').map((e) => e.attempt)
    expect(phase4aAttempts).toContain(1)
    expect(phase4aAttempts).toContain(2)
    expect(phase4aAttempts).toContain(3)
  })
})
```

Before running the test, verify that `buildCostStageEntries` is the actual exported entry point. Open `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs` and search for `export function build`. If the exported name differs (e.g. `buildStageEntries`), update the test imports and calls accordingly. If no public function iterates `completedRounds` in a testable way, instead export `completedRounds` from `costHookBridge.mjs` (add `export` in front of `function completedRounds`) and test it directly:

```javascript
import { completedRounds } from '../lib/costHookBridge.mjs'

describe('completedRounds — disk_round inclusion', () => {
  it('returns [1] when round=0 and disk_round=1', () => {
    expect(completedRounds({ phase4a_round: 0, phase4a_disk_round: 1 }, 'phase4a')).toEqual([1])
  })

  it('returns [1,2,3] when round=2 and disk_round=3', () => {
    expect(completedRounds({ phase4a_round: 2, phase4a_disk_round: 3 }, 'phase4a')).toEqual([1, 2, 3])
  })

  it('returns [1,2] when round=2 and disk_round=0 (legacy/edge)', () => {
    expect(completedRounds({ phase4a_round: 2, phase4a_disk_round: 0 }, 'phase4a')).toEqual([1, 2])
  })

  it('returns [1] when both are 0 (preserve existing minimum-1 behavior)', () => {
    expect(completedRounds({}, 'phase4a')).toEqual([1])
  })
})
```

Use whichever entry point exists. If you exported `completedRounds` to test it directly, that export is fine to keep — it's a small utility and the export carries no risk.

- [ ] **Step 2: Run and verify it FAILS**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`

Expected: at least the `disk_round=3` case FAILS because the current `completedRounds` only consults `phaseX_round` and returns `[1, 2]` instead of `[1, 2, 3]`.

- [ ] **Step 3: Update `completedRounds`**

In `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs`, replace lines 11-15:

```javascript
function completedRounds(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0)
  const max = round > 0 ? round : 1
  return Array.from({ length: max }, (_, index) => index + 1)
}
```

With:

```javascript
function completedRounds(task, phaseId) {
  const round = Number(task?.[`${phaseId}_round`] || 0)
  const diskRound = Number(task?.[`${phaseId}_disk_round`] || 0)
  const max = Math.max(round, diskRound, 1)
  return Array.from({ length: max }, (_, index) => index + 1)
}
```

If you exported `completedRounds` for the test, prefix `function` with `export`.

- [ ] **Step 4: Run the test, verify GREEN**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs`

Expected: all cases pass.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs
git commit -m "fix(qa-plan-orchestrator): include disk_round in cost-report iteration

completedRounds now uses Math.max(round, disk_round, 1) so unvalidated
drafts on disk still show up as cost rows. Sympathetic update to the
round-counter invariant fix."
```

---

## Task 4: Revert the worktree-local patch in `spawnAgents.mjs`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`

The `findEarlierRoundOutput` helper and its call site in `runSingleAgent` were a downstream containment fix for the same bug just fixed at the source. They are now dead code and must come out.

- [ ] **Step 1: Revert the import addition**

In `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` line 2, change:

```javascript
import { basename, dirname, join } from 'node:path'
```

Back to:

```javascript
import { dirname } from 'node:path'
```

- [ ] **Step 2: Remove the fallback block from `runSingleAgent`**

Find the block in `runSingleAgent` (currently around lines 97-109):

```javascript
    // Resume-bridge fallback: when sync bumps the round counter from disk-discovered
    // drafts, getNextPhaseRound returns N+1 and outputFile points at round N+1's file
    // — but the agent just produced round N, which never gets re-validated otherwise.
    // Walk earlier rounds to find a previously-produced output for this phase.
    const fallback = await findEarlierRoundOutput(outputFile)
    if (fallback) {
      return {
        agentId,
        outputFile: fallback.path,
        status: 'completed',
        output: fallback.content,
      }
    }
```

Delete those lines entirely. After the deletion, the function flow goes directly from the `existingOutput` early return to the manifest write.

- [ ] **Step 3: Remove the `findEarlierRoundOutput` helper**

Delete the entire helper function (currently around lines 118-132):

```javascript
async function findEarlierRoundOutput(outputFile) {
  const base = basename(outputFile)
  const m = base.match(/^(.+)_r(\d+)\.md$/)
  if (!m) return null
  const prefix = m[1]
  const round = Number(m[2])
  if (!Number.isFinite(round) || round <= 1) return null
  const dir = dirname(outputFile)
  for (let r = round - 1; r >= 1; r--) {
    const candidate = join(dir, `${prefix}_r${r}.md`)
    const content = await readExistingOutputIfReady(candidate)
    if (content !== null) return { path: candidate, content }
  }
  return null
}
```

- [ ] **Step 4: Verify with `git diff`**

Run: `git diff skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`

Expected: only deletions, all matching the patch added during the BCDA-9155 run. The file should now match what's on `main` (cross-check by running `git diff main -- skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` — output should be empty).

- [ ] **Step 5: Run the existing spawnAgents test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spawnAgents.test.mjs`

Expected: all existing tests pass. (The reverted code is unchanged from `main`'s baseline behavior, which the existing tests already cover.)

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs
git commit -m "revert(qa-plan-orchestrator): remove findEarlierRoundOutput fallback

Worktree-local containment fix for the resume-loop bug (improvement #1)
is dead code now that workflowState.mjs fixes the invariant at the
source. runSingleAgent goes back to its baseline behavior."
```

---

## Task 5: Revert the worktree-local patch in `runPhase.mjs`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:117-151`

- [ ] **Step 1: Revert `seedOutputDraftCopy` to baseline**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`, replace the patched function (currently lines 117-135):

```javascript
export async function seedOutputDraftCopy({ inputDraftPath, outputDraftPath }) {
  if (!inputDraftPath || !outputDraftPath) return
  if (await fileExists(outputDraftPath)) return
  // Resume-bridge fix: when sync bumped the current phase's round counter past a
  // previously-produced draft, prefer carrying that earlier-round draft forward
  // instead of clobbering it with the previous phase's draft. The same-phase
  // earlier round IS the produced output we want to validate; falling back to
  // the previous phase's draft (the original behavior) overwrites good content
  // with stale source material every time the user runs --resume.
  const sameRoundFallback = await findHighestEarlierRoundDraft(outputDraftPath)
  if (sameRoundFallback) {
    await mkdir(dirname(outputDraftPath), { recursive: true })
    await copyFile(sameRoundFallback, outputDraftPath)
    return
  }
  if (!(await fileExists(inputDraftPath))) return
  await mkdir(dirname(outputDraftPath), { recursive: true })
  await copyFile(inputDraftPath, outputDraftPath)
}
```

With the baseline three-line body:

```javascript
export async function seedOutputDraftCopy({ inputDraftPath, outputDraftPath }) {
  if (!inputDraftPath || !outputDraftPath) return
  if (await fileExists(outputDraftPath)) return
  if (!(await fileExists(inputDraftPath))) return
  await mkdir(dirname(outputDraftPath), { recursive: true })
  await copyFile(inputDraftPath, outputDraftPath)
}
```

- [ ] **Step 2: Delete the `findHighestEarlierRoundDraft` helper**

Delete the entire helper (currently lines 137-151):

```javascript
async function findHighestEarlierRoundDraft(outputDraftPath) {
  const { basename: pathBasename, dirname: pathDirname, join: pathJoin } = await import('node:path')
  const dir = pathDirname(outputDraftPath)
  const base = pathBasename(outputDraftPath)
  const m = base.match(/^(qa_plan_phase\d+[ab]?)_r(\d+)\.md$/)
  if (!m) return null
  const prefix = m[1]
  const round = Number(m[2])
  if (!Number.isFinite(round) || round <= 1) return null
  for (let r = round - 1; r >= 1; r--) {
    const candidate = pathJoin(dir, `${prefix}_r${r}.md`)
    if (await fileExists(candidate)) return candidate
  }
  return null
}
```

- [ ] **Step 3: Verify with `git diff`**

Run: `git diff main -- skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`

Expected: the diff should now show ONLY the differences you intend for this PR (max-attempts guardrail will be added in Task 9; right now nothing else should differ from `main`). At this point in the plan the diff against `main` should be empty for this file.

- [ ] **Step 4: Run the runPhase test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

Expected: all tests pass. The reverted `seedOutputDraftCopy` matches what tests already covered before the patch.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs
git commit -m "revert(qa-plan-orchestrator): remove seedOutputDraftCopy resume-fallback

Worktree-local containment fix for the resume-loop bug is dead code now
that workflowState.mjs fixes the invariant at the source. seedOutputDraftCopy
goes back to baseline: copy input draft if output draft does not exist."
```

---

## Task 6: Resume-scenario integration test

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/resumeLoop.test.mjs`

This integration test sets up the exact disk-state-versus-task-state mismatch that triggered the original bug, then exercises the orchestrator's CLI entry to confirm it post-validates the on-disk draft instead of trying to spawn a phantom round.

- [ ] **Step 1: Create the integration test file**

Create `skills/qa-plan-orchestrator/scripts/test/resumeLoop.test.mjs` with the following content:

```javascript
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhaseCli } from '../lib/runPhase.mjs'

// Fixture: a minimal phase4a draft that passes the relevant validators.
// Use a real validator-clean snippet; if downstream validators reject this
// fixture, expand it with the smallest set of sections needed to pass
// validateRoundProgression and (a no-op) validatePhase4aSubcategoryDraft.
const MINIMAL_PHASE4A_DRAFT = `# QA Plan — phase4a

## Phase 4a Subcategory Draft

### Sample Subcategory
- <P1> Sample scenario
  - **Action:** Open the dossier from a Library card.
  - **Expected:** Dossier renders with all panels.

## Explicit Exclusions

1. Out-of-scope item one
2. Out-of-scope item two
`

function setupResumeFixture() {
  const runDir = mkdtempSync(join(tmpdir(), 'resume-loop-'))
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'eval'), { recursive: true })

  // Disk has r1 — agent already produced both the draft AND the agent-output
  // file in a prior session. runSingleAgent's readExistingOutputIfReady checks
  // <runDir>/phase4a_output_r1.md (NOT the qa_plan draft), so both files must
  // exist for the resume short-circuit to fire.
  writeFileSync(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), MINIMAL_PHASE4A_DRAFT)
  writeFileSync(join(runDir, 'phase4a_output_r1.md'), MINIMAL_PHASE4A_DRAFT)

  // task.json says no rounds have been validated yet (the bug case).
  const task = {
    feature_id: 'TEST-RESUME-1',
    primary_feature_id: 'TEST-RESUME-1',
    run_key: 'test-run-1',
    overall_status: 'in_progress',
    current_phase: 'phase_4a_subcategory_draft',
    report_state: 'DRAFT_EXISTS',
    selected_mode: 'auto',
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: 'drafts/qa_plan_phase4a_r1.md',
    latest_draft_phase: 'phase4a',
    latest_review_version: null,
    latest_validation_version: null,
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'test-run-1',
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))

  return runDir
}

describe('resume loop — disk draft post-validation', () => {
  it('post-validates an on-disk r1 draft without re-emitting a manifest', async () => {
    const runDir = setupResumeFixture()
    const previousBridge = process.env.SPAWN_BRIDGE
    process.env.SPAWN_BRIDGE = 'orchestrator'

    try {
      // The CLI should read the disk r1, run post-validation, and update task.phase4a_round
      // to 1 — without ever asking for r2 or writing a spawn manifest.
      let threw = null
      try {
        await runPhaseCli(['phase4a', 'TEST-RESUME-1', runDir])
      } catch (err) {
        threw = err
      }

      // If the test fixture's draft fails downstream validation, the CLI throws.
      // That's still a useful signal — assert no manifest written either way.
      const draftsContents = readdirSync(join(runDir, 'drafts'))
      expect(draftsContents).toContain('qa_plan_phase4a_r1.md')
      expect(draftsContents).not.toContain('qa_plan_phase4a_r2.md')

      const filesInRunDir = readdirSync(runDir)
      const manifestFiles = filesInRunDir.filter((n) => n.startsWith('.orch-') && n.endsWith('-manifest.json'))
      expect(manifestFiles).toEqual([])

      // If the draft passed validation, phase4a_round should be 1.
      // If it threw on a different validator (e.g. coverage ledger missing), that's
      // not what this test is asserting — just confirm we did not respawn.
      if (!threw) {
        const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
        expect(taskAfter.phase4a_round).toBe(1)
      }
    } finally {
      if (previousBridge === undefined) delete process.env.SPAWN_BRIDGE
      else process.env.SPAWN_BRIDGE = previousBridge
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run the integration test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/resumeLoop.test.mjs`

Expected: PASS. With the source fix in place from Task 2, `getNextPhaseRound` returns 1 (because `phase4a_disk_round = 1` after sync, `phase4a_round = 0`), `runSingleAgent` finds the existing r1 file via `readExistingOutputIfReady`, and runs post-validation. No `r2.md` is created and no `.orch-*-manifest.json` is written.

If the test fails because `MINIMAL_PHASE4A_DRAFT` doesn't pass downstream validators (e.g. coverage ledger validator complains), the test still asserts "no manifest written" which is the core resume-loop signal — that assertion should pass regardless. If even that fails, you've broken the source fix; re-examine Task 2.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/resumeLoop.test.mjs
git commit -m "test(qa-plan-orchestrator): integration test for resume-loop fix

Sets up the disk-vs-task mismatch that triggered the original bug
(task says round=0, disk has r1) and asserts the orchestrator
post-validates the on-disk draft without writing a spawn manifest."
```

---

## Task 7: Resume-scenario subprocess smoke test

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs`

- [ ] **Step 1: Add a smoke test case to the existing file**

In `skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs`, add this new `it(...)` block inside the existing `describe('runPhase.mjs CLI smoke test', ...)` block, after the last existing case:

```javascript
  it('post-validates an on-disk draft on resume — does not re-emit a manifest', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runphase-resume-smoke-'))

    // Build the same fixture as resumeLoop.test.mjs but inline so the smoke test is
    // self-contained. Minimum viable draft + task.json + run.json.
    const draftDir = join(runDir, 'drafts')
    const contextDir = join(runDir, 'context')
    const evalDir = join(runDir, 'eval')
    const fs = require('node:fs')
    fs.mkdirSync(draftDir, { recursive: true })
    fs.mkdirSync(contextDir, { recursive: true })
    fs.mkdirSync(evalDir, { recursive: true })

    const minimalDraft = `# QA Plan — phase4a

## Phase 4a Subcategory Draft

### Sample Subcategory
- <P1> Sample scenario
  - **Action:** Open the dossier from a Library card.
  - **Expected:** Dossier renders with all panels.

## Explicit Exclusions

1. Out-of-scope item one
`
    fs.writeFileSync(join(draftDir, 'qa_plan_phase4a_r1.md'), minimalDraft)
    // runSingleAgent reads <runDir>/phase4a_output_r1.md — write it too so the
    // resume short-circuit fires instead of writing a spawn manifest.
    fs.writeFileSync(join(runDir, 'phase4a_output_r1.md'), minimalDraft)
    fs.writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: 'TEST-RESUME-1',
      primary_feature_id: 'TEST-RESUME-1',
      run_key: 'smoke-1',
      overall_status: 'in_progress',
      current_phase: 'phase_4a_subcategory_draft',
      report_state: 'DRAFT_EXISTS',
      selected_mode: 'auto',
      requested_source_families: ['jira'],
      completed_source_families: ['jira'],
      has_supporting_artifacts: false,
      spawn_plan: [],
      artifacts: {},
      latest_draft_version: null,
      latest_draft_path: 'drafts/qa_plan_phase4a_r1.md',
      latest_draft_phase: 'phase4a',
      latest_review_version: null,
      latest_validation_version: null,
      phase4a_round: 0,
      phase4b_round: 0,
      phase5a_round: 0,
      phase5b_round: 0,
      phase6_round: 0,
      return_to_phase: null,
      rerun_active_for_phase: '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, null, 2))
    fs.writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      run_key: 'smoke-1',
      blocking_issues: [],
      advisories: [],
      bypass_audit_log: [],
      spawn_history: [],
      updated_at: new Date().toISOString(),
    }, null, 2))

    const result = spawnSync(
      process.execPath,
      ['scripts/lib/runPhase.mjs', 'phase4a', 'TEST-RESUME-1', runDir],
      {
        cwd: SKILL_ROOT,
        timeout: 30_000,
        env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
      }
    )

    // Whether validation succeeds or fails on the minimal draft, the resume loop
    // signature is "manifest emitted" — assert it is NOT in stdout.
    const stdout = String(result.stdout || '')
    expect(stdout).not.toMatch(/SPAWN_MANIFEST:/)

    // No phantom r2 should be created.
    const draftsAfter = fs.readdirSync(draftDir)
    expect(draftsAfter).not.toContain('qa_plan_phase4a_r2.md')
  })
```

If `require` is not available in the ESM module context (the existing smoke test uses ESM imports), replace the inline `const fs = require('node:fs')` with a top-of-file import: add `import * as fs from 'node:fs'` to the imports. The existing top-of-file imports already include `mkdtempSync` and `existsSync` from `'node:fs'` — extend the destructure to include `readdirSync, mkdirSync, writeFileSync` and use those directly instead of `fs.X`.

The refactored top-of-file import:

```javascript
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
```

And inside the test, use the imported names directly (no `fs.` prefix).

- [ ] **Step 2: Run the smoke test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs`

Expected: all tests pass — the two existing cases and the new resume case.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs
git commit -m "test(qa-plan-orchestrator): subprocess smoke test for resume-loop fix

Boots runPhase.mjs as a subprocess against a fixture run dir with disk
r1 + task.phase4a_round=0; asserts no SPAWN_MANIFEST is emitted and no
phantom r2 draft is created."
```

---

## Task 8: Max-attempts guardrail — failing tests

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

These tests cover the five behaviors in the spec's "Unit — guardrail" section. They require `runSpawnPhase` and `OrchestratorMaxAttemptsError` to be exported from `runPhase.mjs` (Task 9 adds those exports).

- [ ] **Step 1: Update imports**

In `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`, replace the existing import from `'../lib/runPhase.mjs'` with:

```javascript
import {
  applyEvalFixtureIssueFilter,
  isPhase3ResumeAfterDispatch,
  logBypassEntries,
  runValidations,
  seedOutputDraftCopy,
  writeXmindmarkCompanion,
  runSpawnPhase,
  OrchestratorMaxAttemptsError,
} from '../lib/runPhase.mjs'
import { OrchestratorSpawnSignal } from '../lib/spawnAgents.mjs'
```

Also extend the `node:fs` import line if needed:

```javascript
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
```

- [ ] **Step 2: Add the error-class shape test**

Append this `describe` block at the end of the file:

```javascript
describe('OrchestratorMaxAttemptsError', () => {
  it('exposes phaseId and ceiling and includes pointer to problems_log P5 in message', () => {
    const err = new OrchestratorMaxAttemptsError('phase4a', 5)
    expect(err.phaseId).toBe('phase4a')
    expect(err.ceiling).toBe(5)
    expect(err.message).toContain('phase4a')
    expect(err.message).toContain('5')
    expect(err.message).toContain('problems_log.md P5')
    expect(err.message).toContain('improvement_suggestions.md #1')
    expect(err).toBeInstanceOf(Error)
  })
})
```

- [ ] **Step 3: Add the runtime guardrail tests**

Append this `describe` block (also at the end of the file) covering the five behaviors from the spec:

```javascript
function buildSpawnPhaseFixture(phaseId, taskOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), `runspawn-${phaseId}-`))
  mkdirSync(join(runDir, 'drafts'), { recursive: true })
  mkdirSync(join(runDir, 'context'), { recursive: true })

  const baseTask = {
    feature_id: 'TEST-1',
    primary_feature_id: 'TEST-1',
    run_key: 'guard-1',
    overall_status: 'in_progress',
    current_phase: 'phase_3_coverage_mapping', // BEFORE the phase4a gate
    report_state: 'CONTEXT_ONLY',
    selected_mode: 'auto',
    requested_source_families: ['jira'],
    completed_source_families: ['jira'],
    has_supporting_artifacts: false,
    spawn_plan: [],
    artifacts: {},
    latest_draft_version: null,
    latest_draft_path: null,
    latest_draft_phase: null,
    latest_review_version: null,
    latest_validation_version: null,
    phase4a_round: 0,
    phase4b_round: 0,
    phase5a_round: 0,
    phase5b_round: 0,
    phase6_round: 0,
    phase4a_disk_round: 0,
    phase4b_disk_round: 0,
    phase5a_disk_round: 0,
    phase5b_disk_round: 0,
    phase6_disk_round: 0,
    phase4a_attempts: 0,
    phase4b_attempts: 0,
    phase5a_attempts: 0,
    phase5b_attempts: 0,
    phase6_attempts: 0,
    return_to_phase: null,
    rerun_active_for_phase: '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...taskOverrides,
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(baseTask, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: 'guard-1',
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],
    spawn_history: [],
    updated_at: new Date().toISOString(),
  }, null, 2))
  return runDir
}

async function callSpawnPhase(runDir, phaseId) {
  // runSpawnPhase will throw OrchestratorSpawnSignal once it gets past the
  // guardrail and reaches runSingleAgent (no draft on disk = manifest emitted).
  // We catch that signal as expected; we do NOT catch OrchestratorMaxAttemptsError
  // — that's the assertion we want to surface to the test.
  try {
    await runSpawnPhase('TEST-1', runDir, phaseId)
  } catch (err) {
    if (err instanceof OrchestratorSpawnSignal) return
    throw err
  }
}

async function withEnvOverride(overrides, fn) {
  const previous = {}
  for (const [k, v] of Object.entries(overrides)) {
    previous[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  try {
    await fn()
  } finally {
    for (const [k, v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

describe('runSpawnPhase — max-attempts guardrail', () => {
  it('5 successive calls increment phase4a_attempts to 5 without throwing', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a')
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: undefined }, async () => {
        for (let i = 0; i < 5; i++) {
          await callSpawnPhase(runDir, 'phase4a')
        }
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(5)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('6th call throws OrchestratorMaxAttemptsError with phase id and ceiling in message', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a', { phase4a_attempts: 5 })
    try {
      let caught = null
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: undefined }, async () => {
        try {
          await runSpawnPhase('TEST-1', runDir, 'phase4a')
        } catch (err) {
          caught = err
        }
      })
      expect(caught).toBeInstanceOf(OrchestratorMaxAttemptsError)
      expect(caught.phaseId).toBe('phase4a')
      expect(caught.ceiling).toBe(5)
      expect(caught.message).toContain('phase4a')
      expect(caught.message).toContain('5')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('phase advance resets phase4a_attempts to 0 (early-return branch)', async () => {
    // Set current_phase to one PAST phase4a's gate so isPhasePast returns true,
    // and seed a non-zero attempts value. The early-return branch should reset.
    const runDir = buildSpawnPhaseFixture('phase4a', {
      current_phase: 'phase_4b_top_category_draft',
      phase4a_attempts: 3,
    })
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator' }, async () => {
        await runSpawnPhase('TEST-1', runDir, 'phase4a') // returns via PHASE_ALREADY_COMPLETE
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('FQPO_PHASE_MAX_ATTEMPTS=2 lowers the ceiling so the 3rd call throws', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a')
    try {
      let caught = null
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: '2' }, async () => {
        await callSpawnPhase(runDir, 'phase4a') // attempts -> 1
        await callSpawnPhase(runDir, 'phase4a') // attempts -> 2
        try {
          await runSpawnPhase('TEST-1', runDir, 'phase4a') // attempts -> 3, exceeds ceiling 2
        } catch (err) {
          caught = err
        }
      })
      expect(caught).toBeInstanceOf(OrchestratorMaxAttemptsError)
      expect(caught.ceiling).toBe(2)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('FQPO_PHASE_MAX_ATTEMPTS=0 disables the guardrail (100 calls still do not throw)', async () => {
    const runDir = buildSpawnPhaseFixture('phase4a')
    try {
      await withEnvOverride({ SPAWN_BRIDGE: 'orchestrator', FQPO_PHASE_MAX_ATTEMPTS: '0' }, async () => {
        for (let i = 0; i < 100; i++) {
          await callSpawnPhase(runDir, 'phase4a')
        }
      })
      const taskAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(taskAfter.phase4a_attempts).toBe(100)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
```

The `tmpdir` and `join` symbols are already imported at the top of `runPhase.test.mjs`; if vitest reports them as undefined, double-check the imports there.

- [ ] **Step 4: Run the test, verify it FAILS**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

Expected: tests in the new `OrchestratorMaxAttemptsError` and `runSpawnPhase — max-attempts guardrail` blocks FAIL with import errors (`OrchestratorMaxAttemptsError is not exported`, `runSpawnPhase is not exported`).

- [ ] **Step 5: Commit the failing tests**

```bash
git add skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
git commit -m "test(qa-plan-orchestrator): pin max-attempts guardrail behavior (failing)

Covers all 5 spec cases: 5 successive entries increment without throwing,
6th throws OrchestratorMaxAttemptsError, phase advance resets attempts,
FQPO_PHASE_MAX_ATTEMPTS=2 lowers ceiling, FQPO_PHASE_MAX_ATTEMPTS=0 disables.
Tests fail until runPhase.mjs exports runSpawnPhase + the error class and
implements the guardrail."
```

---

## Task 9: Max-attempts guardrail — implementation

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs:164-173` (defaultTask)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (add error class + guardrail in runSpawnPhase)

- [ ] **Step 1: Add `phaseX_attempts` initializers to `defaultTask`**

In `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs`, after the `phaseX_disk_round` block you added in Task 2 (around lines 169-173), add five more lines:

```javascript
    phase4a_disk_round: 0,
    phase4b_disk_round: 0,
    phase5a_disk_round: 0,
    phase5b_disk_round: 0,
    phase6_disk_round: 0,
    phase4a_attempts: 0,
    phase4b_attempts: 0,
    phase5a_attempts: 0,
    phase5b_attempts: 0,
    phase6_attempts: 0,
    return_to_phase: null,
```

- [ ] **Step 2: Add the `OrchestratorMaxAttemptsError` class to `runPhase.mjs`**

In `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`, after the imports block but before the first exported function (line 78 area, just before the `writeXmindmarkCompanion` JSDoc), add:

```javascript
export class OrchestratorMaxAttemptsError extends Error {
  constructor(phaseId, ceiling) {
    super(
      `Phase ${phaseId} exceeded max attempts (${ceiling}). ` +
      'This usually means the resume loop has diverged. ' +
      'See output/qa-plan-orchestrator/BCDA-9155/problems_log.md P5 and ' +
      'improvement_suggestions.md #1. ' +
      'Inspect drafts/ and task.json round counters before retrying.'
    )
    this.name = 'OrchestratorMaxAttemptsError'
    this.phaseId = phaseId
    this.ceiling = ceiling
  }
}
```

- [ ] **Step 3: Export `runSpawnPhase` and add the guardrail**

Find `runSpawnPhase` (around line 497). Add `export ` at the front of the declaration AND modify the body. Replace the existing function declaration through the `if (phaseId === 'phase3' ...)` line:

```javascript
async function runSpawnPhase(featureId, runDir, phaseId) {
  const state = await loadState(featureId, runDir)
  const gate = PHASE_TO_GATE[phaseId]
  const rerunRequested = String(state.task.return_to_phase || '').trim().toLowerCase() === phaseId

  if (isPhasePast(state.task.current_phase, gate) && !rerunRequested) {
    console.log(`PHASE_ALREADY_COMPLETE: ${phaseId}`)
    return
  }

  if (phaseId === 'phase3' && !(await isPhase3ResumeAfterDispatch(runDir))) {
```

With:

```javascript
export async function runSpawnPhase(featureId, runDir, phaseId) {
  const state = await loadState(featureId, runDir)
  const gate = PHASE_TO_GATE[phaseId]
  const rerunRequested = String(state.task.return_to_phase || '').trim().toLowerCase() === phaseId
  const attemptsKey = `${phaseId}_attempts`

  if (isPhasePast(state.task.current_phase, gate) && !rerunRequested) {
    if (Number(state.task[attemptsKey] || 0) > 0) {
      state.task[attemptsKey] = 0
      await saveState(state)
    }
    console.log(`PHASE_ALREADY_COMPLETE: ${phaseId}`)
    return
  }

  // Per-phase max-attempts guardrail. Counts every entry into runSpawnPhase
  // for this phaseId across --resume cycles. A diverging resume loop will
  // increment without bound; this stops it after `ceiling` attempts.
  // Reset to 0 on phase advance (above). Default ceiling 5; override via
  // FQPO_PHASE_MAX_ATTEMPTS=N (use 0 to disable).
  const ceiling = Number(process.env.FQPO_PHASE_MAX_ATTEMPTS ?? 5)
  state.task[attemptsKey] = Number(state.task[attemptsKey] || 0) + 1
  await saveState(state)
  if (ceiling > 0 && state.task[attemptsKey] > ceiling) {
    throw new OrchestratorMaxAttemptsError(phaseId, ceiling)
  }

  if (phaseId === 'phase3' && !(await isPhase3ResumeAfterDispatch(runDir))) {
```

The increment-then-saveState ensures the counter survives the `OrchestratorSpawnSignal` throw later in the function. The `export` keyword makes the function callable from tests.

- [ ] **Step 4: Run the runPhase tests, verify GREEN**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`

Expected: all tests pass, including the new `OrchestratorMaxAttemptsError` shape test.

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`

Expected: still passes — the new `phaseX_attempts` defaults don't affect any existing assertion.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs
git commit -m "feat(qa-plan-orchestrator): max-attempts guardrail per phase

runSpawnPhase increments task.phaseX_attempts at every entry, throws
OrchestratorMaxAttemptsError past a default ceiling of 5 (override via
FQPO_PHASE_MAX_ATTEMPTS, 0 disables), resets to 0 when the phase
advances past its gate.

Belt-and-suspenders for improvement #9 — even if the round-counter
invariant regresses, a diverging --resume loop fails loudly after
5 cycles instead of silently racking up empty cost rows."
```

---

## Task 10: Full test suite + branch cleanup

**Files:** none (verification only)

- [ ] **Step 1: Run the full vitest suite from the worktree root**

Run: `npm run test:vitest`

Expected: all green. If any test outside the files you touched in this PR fails, investigate — the round-counter invariant change might have a consumer you didn't anticipate. Possible suspects (greppable):

```
grep -rn "_round\b" skills/ lib/ --include="*.mjs" | grep -v test | grep -v _disk_round
```

Compare each hit against the expected behavior in this plan's "Context for the implementer" section.

- [ ] **Step 2: Verify the diff against `main` is contained to the expected files**

Run: `git diff --stat main`

Expected files changed (no others):
- `docs/superpowers/specs/2026-05-06-orchestrator-resume-loop-fix-design.md` (already committed earlier)
- `docs/superpowers/plans/2026-05-06-orchestrator-resume-loop-fix.md` (this file, after final save)
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/costHookBridge.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`
- `skills/qa-plan-orchestrator/scripts/test/workflowState.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/runPhaseCli.smoke.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/costHookBridge.test.mjs` (new)
- `skills/qa-plan-orchestrator/scripts/test/resumeLoop.test.mjs` (new)

If extra files appear, investigate. If files are missing, you skipped a task.

- [ ] **Step 3: Sanity-check the spawnAgents.mjs revert**

Run: `git diff main -- skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`

Expected: empty output. The file should match `main` exactly. If it doesn't, you missed a revert in Task 4.

- [ ] **Step 4: Verify the worktree is clean**

Run: `git status --short`

Expected: empty (all changes committed). If anything is uncommitted, decide whether it belongs in this PR or as a follow-up.

- [ ] **Step 5: Final summary commit (optional)**

If `docs/superpowers/plans/2026-05-06-orchestrator-resume-loop-fix.md` was not committed at the start of execution, commit it now:

```bash
git add docs/superpowers/plans/2026-05-06-orchestrator-resume-loop-fix.md
git commit -m "docs: add implementation plan for resume-loop fix"
```

---

## Out of scope (explicitly NOT in this PR)

- Migration of `task.json` files from in-flight runs (drop-on-the-floor — new runs start clean).
- Improvements #2 through #8 and #10 from `output/qa-plan-orchestrator/BCDA-9155/improvement_suggestions.md`. Each is a separate sub-project.
- Refactoring `syncTaskDraftState`'s `latest_draft_path` resolution or rerun-phase handling.
- Confluence publication, GitHub-issue filing, or any change to the BCDA-9155 final plan output.
