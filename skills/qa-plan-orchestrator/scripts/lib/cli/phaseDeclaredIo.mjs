// PURE: what each dispatch branch declares it will read and write.
//
// Every path is taken from the resolver the pipeline ITSELF uses, never
// re-derived here. That is the whole discipline of this module: a guessed path
// is strictly worse than no declaration, because the S6 completeness gate turns
// "declared but absent" into a violation and a path nothing was ever going to
// write becomes a permanent false one. resolvePhaseSpawnOutputFiles documents
// the same trap for phase4c's zero-groups branch, where the generic fallback
// names a file NEITHER 4c path writes.
//
// Which is also why the non-spawn table below is short, and why phase0_5 and
// phase4_5 appear nowhere in it: phase0_5 authenticates a Figma session and
// phase4_5 delegates to the xf-audit gate, so neither has a run-dir artifact of
// its own. A phase with no io rows is not a violation; a phase with a WRONG io
// row is.
import { join } from 'node:path'
import { resolvePhaseSpawnOutputFiles, resolvePhasePrerequisiteFiles } from '../promptDrafting/phasePaths.mjs'

/** The branches whose outputs resolvePhaseSpawnOutputFiles already owns. */
export const SPAWN_OUTPUT_PHASES = Object.freeze([
  'phase1', 'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase5b', 'phase6',
])

const SPAWN_OUTPUT_PHASE_SET = new Set(SPAWN_OUTPUT_PHASES)

// Each entry is grounded in the branch's own write site:
//   phase0    loadState/saveState create both state files
//   phase2    runPhase2 logs this exact path as PHASE_2_COMPLETE
//   phase2_5  runPhase2_5 writeJsonAtomic(spinePath, ...)
//   phase7    phase7Finalization logs this exact path as PHASE_7_COMPLETE
const NON_SPAWN_OUTPUTS = {
  phase0: (featureId, runDir) => [join(runDir, 'task.json'), join(runDir, 'run.json')],
  phase2: (featureId, runDir) => [join(runDir, 'context', `artifact_lookup_${featureId}.md`)],
  phase2_5: (featureId, runDir) => [join(runDir, 'coverage_spine.json')],
  phase7: (featureId, runDir) => [join(runDir, 'qa_plan_final.md')],
}

function declaredOutputs(phaseId, featureId, runDir, task) {
  if (SPAWN_OUTPUT_PHASE_SET.has(phaseId)) {
    return resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task)
  }
  const resolve = NON_SPAWN_OUTPUTS[phaseId]
  return resolve ? resolve(featureId, runDir) : []
}

/**
 * Pure: `[{ direction, path }]` for one phase — inputs first, in the order the
 * prerequisite check enforces them, then outputs.
 */
export function declaredPhaseIo(phaseId, featureId, runDir, task = {}) {
  const safeTask = task || {}
  const inputs = resolvePhasePrerequisiteFiles(phaseId, featureId, runDir, safeTask)
  const outputs = declaredOutputs(phaseId, featureId, runDir, safeTask)
  return [
    ...inputs.map((path) => ({ direction: 'in', path })),
    ...outputs.map((path) => ({ direction: 'out', path })),
  ]
}
