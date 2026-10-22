import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { isLibraryExecutionUnit, requiredLibrarySession, requiredLibraryLane, requiredLibraryPromptEnvironment, assertRequiredLibraryBatch } from '../browser-session/requiredLibraryScheduling.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { unitSessionName } from '../browser-session/sessionName.mjs'
import { buildScenarioPrompt } from '../scenario-execution/scenarioRunner.mjs'
import { derivePhase2PromptOpts } from '../scenario-execution/phase2Wiring.mjs'
import { scenarioAttemptCounter } from './v3AttemptCounter.mjs'

export function v3DispatchEntries(selected, envInfo, run, opts, events, laneSessions) {
  assertRequiredLibraryBatch(selected, envInfo, opts.coverageManifest)
  const attemptCount = scenarioAttemptCounter(events)
  return selected.map((scenario, index) => {
    const generation = attemptCount(scenario.id) + 1
    const required = hasRequiredLibraryPolicy(envInfo) && isLibraryExecutionUnit(scenario, opts.coverageManifest)
    const proposed = laneSessions ? laneSessions[index] : undefined
    const laneSession = required ? requiredLibrarySession(opts.runDir, scenario, opts.coverageManifest, proposed) : proposed
    const promptEnvironment = required ? requiredLibraryPromptEnvironment(envInfo, requiredLibraryLane(scenario, opts.coverageManifest)) : envInfo
    const promptSession = unitSessionName(opts.runDir, laneSession)
    const promptOpts = derivePhase2PromptOpts({
      scenario, strategyTestRunDir: run.strategy_test_run_dir,
      invariants: opts.invariantsDoc, capture: run.capture, probes: run.probes,
      coverageManifest: opts.coverageManifest,
    })
    const prompt = buildScenarioPrompt(scenario, promptEnvironment, '', envInfo.headless, opts.runDir, {
      ...promptOpts, generation, sessionName: promptSession, executionHandoff: opts.executionHandoff, executionMode: 'v3',
      sessionOwnerDir: opts.sessionOwnerDir ?? SESSION_OWNER_DIR,
      provenAbsenceProjection: scenario.proven_absence_projection,
      ...(opts.executionControl ? { executionControl: {
        policy: opts.executionControl.policy,
        attempt: { run_id: run.run_id ?? opts.executionControl.policy.run_id ?? 'unknown',
          unit_id: scenario.id, kind: 'scenario', generation },
      } } : {}),
    })
    return {
      scenario, prompt, promptOpts, generation, laneSession, promptSession,
      sessionOwnerDir: opts.sessionOwnerDir ?? SESSION_OWNER_DIR,
    }
  })
}
