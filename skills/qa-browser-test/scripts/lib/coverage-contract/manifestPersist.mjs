// skills/qa-browser-test/scripts/lib/coverage-contract/manifestPersist.mjs
// The fresh-freeze write path of generateCoverageExecutionManifest, split out of
// manifestGeneration.mjs: seal a brand-new manifest, persist it (and any
// carry-forward results) atomically, then seed the run's scenario projection from
// it. Reached only when no manifest exists on disk yet — a resume returns before
// any of this, which is what makes the seeding below a freeze-time-only event.

import { join } from 'node:path'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { buildManifest } from './manifestBuilder.mjs'
import { freezeManifest, carryForwardResults } from './manifestFreeze.mjs'
import { materializeAndQuarantine } from '../unit-commit/quarantineStore.mjs'

// I/O: freeze a new manifest, always through the CURRENT builder — Task 6 adds no
// path that freezes a new legacy-shaped manifest — then persist and return it.
//
// The persisted manifest must contain ONLY the fields freezeManifest sealed into
// content_hash — carried_results is computed separately and is NOT part of the
// hashed content, so it must never ride along on the same JSON object (a
// downstream re-hash of the file would otherwise disagree with content_hash and
// read as tampering). Carry-forward results live in their own sibling file,
// written only when there is something to carry. Both writes go through the atomic
// write-temp-then-rename helper (lib/json-io.mjs) — the rest of the coverage-contract
// feature (atomicUnitCommit.mjs) already uses it — so a crash/SIGKILL mid-write can
// never truncate this content-addressed source-of-truth file.
export async function freezeAndPersistManifest(runDir, manifestPath, buildArgs) {
  const frozen = freezeManifest(buildManifest(buildArgs))

  // No check journal exists yet at the Stage-3 boundary (Task 6 owns it) — an empty
  // priorResults input is the correct default for a fresh manifest's first freeze,
  // and it is why the sibling write below is unreachable from this call site today.
  const carried = carryForwardResults(frozen, [])

  await writeJsonAtomic(manifestPath, frozen)
  if (carried.length > 0) {
    await writeJsonAtomic(join(runDir, 'carried_results.json'), carried)
  }

  await seedScenarioProjection(runDir, frozen)
  return frozen
}

// I/O: Fix A1 (Task 2) — the instant a NEW manifest freezes, seed task.scenarios with
// one pending entry per browser execution unit, establishing the projection's identity
// up front rather than letting it drift in later from whatever test_progress.md
// happens to parse. A no-op when task.json does not exist yet (never conjures one
// into existence); a resume never reaches this function at all.
// materializeAndQuarantine (review follow-up, Task 2 — shared materialize+quarantine
// I/O helper) is the only place that reads/writes task.json around the freeze. Extras
// (an id the fresh manifest does not own, e.g. carried over from a prior plan
// revision) are quarantined rather than silently dropped. No parsed test_progress.md
// exists yet at freeze time, so no `knownStatuses` is passed here.
async function seedScenarioProjection(runDir, frozen) {
  const taskPath = join(runDir, 'task.json')
  const existingTask = await readJson(taskPath, null)
  if (!existingTask) return
  const { scenarios: seededScenarios } = await materializeAndQuarantine({
    runDir, manifest: frozen, scenarios: existingTask.scenarios || [],
  })
  await writeJsonAtomic(taskPath, { ...existingTask, scenarios: seededScenarios, updated_at: nowIso() })
}
