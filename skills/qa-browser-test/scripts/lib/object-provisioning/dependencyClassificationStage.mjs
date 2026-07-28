// skills/qa-browser-test/scripts/lib/object-provisioning/dependencyClassificationStage.mjs
// Slice 4 (Task 9) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated
// runDependencyClassification here verbatim. It has since been decomposed on its own
// terms across three collaborators, each a named step of the stage: depClassifierResume
// (the in_progress arm), depClassifierDispatch (the spawn tail) and
// depClassifierSpawnBudget (the attempt accounting they share). What is left here is the
// wiring and the order.
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { countDepClassifierSpawns } from './depClassifierSpawnBudget.mjs'
import { resumeDepClassifier } from './depClassifierResume.mjs'
import { dispatchDepClassifier } from './depClassifierDispatch.mjs'

export async function runDependencyClassification(state, opts) {
  const status = state.task.stages.dependency_classification?.status
  if (status === 'completed') return state

  // Read the spawn events ONCE, before either arm appends anything of its own. Both
  // numbers this stage records derive from this single count: the resume arm's
  // agent_complete carries it as-is (this attempt's number, pairing with the dispatch
  // that produced the output it is reading), and the dispatch arm records itself as
  // count + 1. Re-reading between them would let a resume that re-dispatches number its
  // own agent_complete against events it had just written.
  const spawnCount = countDepClassifierSpawns(await readEvents(opts.runDir))

  if (status === 'in_progress') {
    const completed = await resumeDepClassifier(state, opts.runDir, spawnCount)
    if (completed) return completed
  }

  return await dispatchDepClassifier(state, opts.runDir, spawnCount)
}
