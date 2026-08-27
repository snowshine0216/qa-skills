import { buildScenarioManifest } from '../scenario-execution/scenarioRunner.mjs'
import { attemptResultPath } from '../unit-commit/unitContainer.mjs'

export function buildPreparedRequest(runDir, entry, parallel) {
  const spawnRequest = buildScenarioManifest(runDir, entry.scenario, entry.prompt, {
    generation: entry.generation, laneSession: entry.laneSession,
    attemptScoped: !parallel, sessionOwnerDir: entry.sessionOwnerDir,
  }).requests[0]
  return {
    unit_id: entry.scenario.id, generation: entry.generation, lane: entry.laneSession ?? null,
    prompt: entry.prompt,
    output_path: attemptResultPath(runDir, 'scenario', entry.scenario.id, entry.generation),
    scratch_dir: entry.scratchDir, dispatch_identity: spawnRequest.dispatch_identity,
    dispatch_evidence: spawnRequest.dispatch_evidence,
  }
}
