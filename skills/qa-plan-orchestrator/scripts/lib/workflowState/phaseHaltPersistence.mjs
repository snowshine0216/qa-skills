// Shared durable halt boundary for phase failures that previously escaped with
// only stderr. The original error remains the caller's control flow; this
// module records explanation and terminal state without reclassifying agent
// dispatch signals as failures.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { recordFailedStep, recordStep } from '../trace/stepTrace.mjs'
import { saveState } from './runStateIO.mjs'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'

const TASK_PHASES = Object.freeze({
  phase0_5: 'phase_0_5_ux_preflight',
  phase2_5: 'phase_2_5_coverage_spine',
  phase7: 'phase_7_finalization',
})

const errorMessage = (error) => error instanceof Error ? error.message : String(error)

const issueMessages = (blockingIssues, error) => {
  const supplied = Array.isArray(blockingIssues) ? blockingIssues : []
  return supplied.length > 0 ? supplied.map(String) : [errorMessage(error)]
}

function haltMarkdown({ featureId, phaseId, error, issues, feedback }) {
  return [
    `# ${featureId} ${phaseId} Halt`,
    '',
    `- Phase: ${phaseId}`,
    `- Status: blocked`,
    `- Reason: ${errorMessage(error)}`,
    '',
    '## Blocking issues',
    '',
    ...issues.map((issue) => `- ${issue}`),
    ...(feedback ? ['', '## Feedback', '', String(feedback)] : []),
    '',
  ].join('\n')
}

function appendBlockingIssues(run, { phaseId, issues, haltPath, timestamp }) {
  const existing = Array.isArray(run.blocking_issues) ? run.blocking_issues : []
  const incoming = issues.map((message) => ({ phase_id: phaseId, message, halt_path: haltPath, timestamp }))
  const keys = new Set(existing.map((issue) => `${issue?.phase_id}:${issue?.message}`))
  return [...existing, ...incoming.filter((issue) => !keys.has(`${issue.phase_id}:${issue.message}`))]
}

function appendAsked(run, event) {
  const chain = Array.isArray(run.decision_chain) ? run.decision_chain : []
  return [...chain, event]
}

async function recordPhaseHaltStep(runDir, { phaseId, error }) {
  if (isOperatorAskHalt(error)) {
    await recordStep(runDir, {
      phaseId, name: 'phase_halt', status: 'halted', reason: errorMessage(error),
    })
    return
  }
  await recordFailedStep(runDir, { phaseId, name: 'phase_halt', error })
}

/** Persist one terminal phase halt. Returns inertly for spawn control flow. */
export async function persistPhaseHalt({
  featureId, runDir, phaseId, state, error, blockingIssues = [], feedback = null,
}) {
  if (error instanceof OrchestratorSpawnSignal) return { persisted: false, haltPath: null }
  const timestamp = nowIso()
  const issues = issueMessages(blockingIssues, error)
  const haltPath = join(runDir, `halt_${phaseId}.md`)
  await writeFile(haltPath, haltMarkdown({ featureId, phaseId, error, issues, feedback }), 'utf8')
  await recordPhaseHaltStep(runDir, { phaseId, error })
  state.task.current_phase = TASK_PHASES[phaseId] ?? phaseId
  state.task.overall_status = 'blocked'
  state.task.terminal = { status: 'blocked', phase_id: phaseId, reason: errorMessage(error), halt_path: haltPath, timestamp }
  state.run.blocking_issues = appendBlockingIssues(state.run, { phaseId, issues, haltPath, timestamp })
  if (isOperatorAskHalt(error)) {
    state.run.decision_chain = appendAsked(state.run, {
      event: 'asked', phase_id: phaseId, ts: timestamp, reason: errorMessage(error),
    })
  }
  await saveState(state)
  return { persisted: true, haltPath }
}

/** Clear only the active terminal marker/issues for a phase after recovery. */
export function clearPhaseHalt({ phaseId, state }) {
  const ownsTerminal = state.task.terminal?.phase_id === phaseId
  if (ownsTerminal) delete state.task.terminal
  const issues = Array.isArray(state.run.blocking_issues) ? state.run.blocking_issues : []
  state.run.blocking_issues = issues.filter((issue) => issue?.phase_id !== phaseId)
  const noTerminal = state.task.terminal === undefined
  if (state.task.overall_status === 'blocked' && noTerminal && state.run.blocking_issues.length === 0) {
    state.task.overall_status = 'in_progress'
  }
  return state
}
