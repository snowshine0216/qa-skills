// Lifecycle bridge for phases that run after final_report finalized the tracked task.
// These phases are real work, so they must appear in events.jsonl as real attempts
// rather than as reserved-but-not-run dashboard rows.
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import {
  appendAgentCompleteEvent,
  appendEndEvent,
  appendStartEvent,
  readEvents,
} from '../unit-commit/eventsLogger.mjs'
import { POST_COMPLETION_STAGES } from '../run-context/stagePipeline.mjs'

const OUTPUT_NAMES = Object.freeze({
  repro_report: 'reverification_report.md',
  suggestion_generation: 'improvement_suggestions.md',
  github_issues: 'github_issues_filed.json',
})

const AGENT_STAGES = new Set(['repro_report', 'suggestion_generation'])

export const isPostCompletionStage = (stage) => POST_COMPLETION_STAGES.includes(stage)

export const postCompletionOutputPath = (runDir, stage) => (
  OUTPUT_NAMES[stage] ? join(runDir, OUTPUT_NAMES[stage]) : null
)

export async function hasPostCompletionOutput(runDir, stage) {
  const path = postCompletionOutputPath(runDir, stage)
  if (!path) return false
  try {
    return (await stat(path)).size > 0
  } catch {
    return false
  }
}

const lifecycleRows = (events, stage) => events.filter((event) => (
  event?.stage === stage && (event.kind === 'start' || event.kind === 'end')
))

const highestAttempt = (rows) => rows.reduce(
  (highest, event) => Math.max(highest, Number(event.attempt) || 1),
  1,
)

const hasKind = (events, stage, attempt, kind) => events.some((event) => (
  event?.stage === stage && event.kind === kind && (Number(event.attempt) || 1) === attempt
))

export async function preparePostCompletionLifecycle(runDir, stage) {
  if (!isPostCompletionStage(stage)) return null
  const events = await readEvents(runDir)
  const rows = lifecycleRows(events, stage)
  const highest = highestAttempt(rows)
  const outputReady = await hasPostCompletionOutput(runDir, stage)
  const attempt = hasKind(rows, stage, highest, 'end') && !outputReady ? highest + 1 : highest
  await appendStartEvent(runDir, { stage, attempt, timestamp: nowIso() })
  return attempt
}

export async function completePostCompletionLifecycle(runDir, stage) {
  if (!isPostCompletionStage(stage)) return
  const events = await readEvents(runDir)
  const attempt = highestAttempt(lifecycleRows(events, stage))
  if (AGENT_STAGES.has(stage) && hasKind(events, stage, attempt, 'spawn')) {
    await appendAgentCompleteEvent(runDir, { stage, attempt, timestamp: nowIso() })
  }
  await appendEndEvent(runDir, { stage, attempt, timestamp: nowIso() })
}
