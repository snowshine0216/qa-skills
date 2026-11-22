// Rows for a scheduled session nothing stamped (SPEC-verify-areview-cost §4.4, §4.8). Pure. Interactive
// file (C) and fix (D) runs stamp; scheduled sessions C and D run their verbs outside the agent session,
// so they do not stamp and the session JSON is their only record. The whole session is one stage of one run: a `session-usage` row with the
// reported total, and one `run-cost` row whose single step is that stage (usdSource 'reported', wall
// = duration_ms, AI time = duration_api_ms as activeMs and aiMs, the field run-cost rows time AI work by). Its session summary has no rest, shared or unrecorded
// part, so the run total is the session total.
import { zeroTokens } from '../../../../../../lib/run-trace/usage/usageCost.mjs'
import { RUN_COST_CONFIG } from '../usage/runCostConfig.mjs'
import { RUN_COST_LANE } from '../usage/runCostCore.mjs'
import { runKeyOf } from '../usage/runKeys.mjs'
import { buildSessionRow, shanghaiDay } from '../usage/sessionRows.mjs'

// Session letter → the stage's stamp skill and its step (the run-cost config's names).
export const STAGES = Object.freeze({
  A: Object.freeze({ skill: 'automation-review', step: 'analyze' }),
  B: Object.freeze({ skill: 'automation-review-hand', step: 'hand' }),
  C: Object.freeze({ skill: 'automation-review-file', step: 'file' }),
  D: Object.freeze({ skill: 'automation-review-fix', step: 'agent work' }),
})

export const LOG_REF_DIR = 'output/automation-review/logs/sessions'

export const scheduledFacts = (s) => ({ letter: s.letter, runId: s.runId, slot: s.slot, profile: s.profile, file: s.file })

const sourceOf = (kind, s, readAt) => ({ kind, ref: `${LOG_REF_DIR}/${s.file}`, hash: null, readAt })

const sessionRowOf = (s, stage, readAt) => {
  const stamp = { skill: stage.skill, runDir: s.runDir, startedAt: s.startedAt, endedAt: s.endedAt }
  const row = buildSessionRow({ runtime: 'claude', sessionId: s.reading.sessionId, stamps: [stamp] }, s.reading, readAt)
  return { ...row, facts: { ...row.facts, scheduled: scheduledFacts(s) }, source: sourceOf('usage-claude', s, readAt) }
}

const usdSourceOf = (usd) => (usd === null ? null : 'reported')

const stepOf = (s, stage) => ({
  name: stage.step, status: s.isError ? 'error' : 'ok', wallMs: s.wallMs, activeMs: s.reading.activeMs, aiMs: s.reading.activeMs, gateWaitMs: 0,
  tokens: s.reading.tokens, byModel: s.byModel, usd: s.reading.costUsd, usdSource: usdSourceOf(s.reading.costUsd), subagents: [],
})

const emptyPart = () => ({ tokens: zeroTokens(), usd: 0 })

const sessionSummary = (s) => ({
  transcriptFound: null, pricedTotal: { tokens: s.reading.tokens, usd: null }, restOfSession: emptyPart(),
  shared: { ...emptyPart(), runs: [] }, notRecorded: { ...emptyPart(), runs: [] }, rateAsOf: null,
})

const runCostRowOf = (s, stage, readAt) => {
  const runKey = runKeyOf(stage.skill, s.runDir, RUN_COST_CONFIG)
  const step = stepOf(s, stage)
  const totals = { wallMs: s.wallMs, activeMs: step.activeMs, aiMs: step.aiMs, gateWaitMs: 0, tokens: step.tokens, usd: step.usd, usdSource: step.usdSource, unpricedModels: [] }
  return {
    id: `${RUN_COST_LANE}:claude:${s.reading.sessionId}:${runKey}`, lane: RUN_COST_LANE, date: shanghaiDay(s.startedAt),
    project: null, view: null, job: null, model: null,
    facts: {
      skill: stage.skill, runDir: s.runDir, runKey, sessionId: s.reading.sessionId, window: { start: s.startedAt, end: s.endedAt },
      stepsFrom: 'session-json', steps: [step], totals, sharedWith: [], session: sessionSummary(s), scheduled: scheduledFacts(s),
    },
    source: sourceOf('usage-run-cost', s, readAt),
  }
}

/** s: a placed scheduled session (sessionLogs.mjs) → [session-usage row, run-cost row]. */
export const newSessionRows = (s, readAt) => {
  const stage = STAGES[s.letter]
  return [sessionRowOf(s, stage, readAt), runCostRowOf(s, stage, readAt)]
}
