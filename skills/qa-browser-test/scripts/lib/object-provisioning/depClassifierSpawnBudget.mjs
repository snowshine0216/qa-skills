// skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierSpawnBudget.mjs
// The dependency_classification stage's spawn-attempt budget: how many times this run
// has already dispatched qa-dep-classifier, and what to tell the operator when one of
// those dispatches came back without a usable result. Split out of
// object-provisioning/dependencyClassificationStage.mjs's runDependencyClassification,
// which Slice 4 of the runStage.mjs decomposition had relocated verbatim (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/).
//
// TWO failure modes share ONE budget: the subagent wrote no output at all, and it wrote
// output that dropped seed entries. Both mean "this attempt produced nothing the stage
// can complete on", so both are charged to the same count and both re-dispatch below the
// cap. They differ only in prose — which is why they are two functions over one counter
// rather than one function with a flag.
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'

// Pure: how many spawn attempts this run has already charged to the
// dependency_classification stage. Matches the per-stage counting every other spawning
// stage does (test-plan/testPlanSpawnBudget.mjs, review/reviewSpawnBudget.mjs,
// run-reporting/finalReportDispatch.mjs): `kind === 'spawn'` scoped to the stage name.
export function countDepClassifierSpawns(events) {
  return events.filter((e) => e.kind === 'spawn' && e.stage === 'dependency_classification').length
}

// Pure: what an absent objects manifest means at `attempts` prior attempts — either the
// budget is spent (a hard failure) or another dispatch is owed. The problem string is
// also the thrown Error's message, so operator prose and control flow cannot drift apart.
export function missingOutputOutcome(attempts) {
  if (attempts >= MAX_SPAWN_ATTEMPTS) {
    return {
      exhausted: true,
      problem: `dependency_classification stage failed after ${attempts} spawn attempts. Missing: objects_to_create.json`,
      remedy: 'Subagent failed to write output file — check absolute path and directory permissions.',
    }
  }
  return {
    exhausted: false,
    problem: `dependency_classification output missing after spawn attempt ${attempts}. Missing: objects_to_create.json`,
    remedy: `Re-emitting spawn manifest (attempt ${attempts + 1}/${MAX_SPAWN_ATTEMPTS}).`,
  }
}

// Pure: what a dropped seed entry means at `attempts` prior attempts. `message` is
// assertSeedEntriesPreserved's own text, which names the entries that went missing.
// Deliberately never says "Missing: objects_to_create.json" — on this path the manifest
// is present and readable, it is its CONTENTS that are unusable.
export function droppedSeedOutcome(attempts, message) {
  if (attempts >= MAX_SPAWN_ATTEMPTS) {
    return {
      exhausted: true,
      problem: `dependency_classification: ${message} after ${attempts} spawn attempts`,
      remedy: 'Subagent dropped seed entries.',
    }
  }
  return {
    exhausted: false,
    problem: `dependency_classification: ${message} on attempt ${attempts}`,
    remedy: `Re-emitting spawn manifest (attempt ${attempts + 1}/${MAX_SPAWN_ATTEMPTS}).`,
  }
}
