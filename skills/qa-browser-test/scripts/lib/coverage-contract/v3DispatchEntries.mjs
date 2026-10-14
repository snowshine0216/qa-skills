import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { unitSessionName } from '../browser-session/sessionName.mjs'
import { buildScenarioPrompt } from '../scenario-execution/scenarioRunner.mjs'
import { derivePhase2PromptOpts } from '../scenario-execution/phase2Wiring.mjs'
import { scenarioAttemptCounter } from './v3AttemptCounter.mjs'

export function v3DispatchEntries(selected, envInfo, run, opts, events, laneSessions) {
  const attemptCount = scenarioAttemptCounter(events)
  return selected.map((scenario, index) => {
    const generation = attemptCount(scenario.id) + 1
    const laneSession = laneSessions ? laneSessions[index] : undefined
    const promptSession = unitSessionName(opts.runDir, laneSession)
    const promptOpts = derivePhase2PromptOpts({
      scenario, strategyTestRunDir: run.strategy_test_run_dir,
      invariants: opts.invariantsDoc, capture: run.capture, probes: run.probes,
      coverageManifest: opts.coverageManifest,
    })
    const prompt = buildScenarioPrompt(scenario, envInfo, '', envInfo.headless, opts.runDir, {
      ...promptOpts, generation, sessionName: promptSession,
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
