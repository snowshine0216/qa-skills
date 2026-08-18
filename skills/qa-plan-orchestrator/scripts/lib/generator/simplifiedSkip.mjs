// PURE: skip 5a/sidecar only when the run stamp is exactly `simplified`.
// Missing, unknown, or unstamped → Current QPO. Never infer simplified.
// Never read live FQPO_GENERATOR. I/O (task.json) stays at the caller edge.
import { join } from 'node:path'
import { readGeneratorStamp } from './generatorEnv.mjs'

export function isSimplifiedGenerator(taskOrRun) {
  return readGeneratorStamp(taskOrRun) === 'simplified'
}

export function previousPhaseMap(task) {
  return {
    phase4c: 'phase4a',
    phase4b: 'phase4a',
    phase4_5: 'phase4b',
    phase5a: 'phase4b',
    phase5b: isSimplifiedGenerator(task) ? 'phase4_5' : 'phase5a',
    phase6: 'phase5b',
  }
}

export function fallbackPhase5bDraftName(task) {
  return isSimplifiedGenerator(task) ? 'qa_plan_phase4_5_r1.md' : 'qa_plan_phase5a_r1.md'
}

export function phase5bPrerequisiteFiles({ featureId, runDir, task, inputDraftPath }) {
  const lookup = join(runDir, 'context', `artifact_lookup_${featureId}.md`)
  const fiveANotes = isSimplifiedGenerator(task)
    ? []
    : [
      join(runDir, 'context', `review_notes_${featureId}.md`),
      join(runDir, 'context', `review_delta_${featureId}.md`),
    ]
  return [lookup, ...fiveANotes, inputDraftPath]
}
