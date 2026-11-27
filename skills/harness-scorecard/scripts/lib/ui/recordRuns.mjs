// The runs of a Cost by step view, one per task-metric record share (SPEC-records-only, T38). Pure.
// A function's stamp skills pick its cost keys (costSkills.mjs runSkill) and so the TASK_SOURCES descriptors its
// Spend sums (taskCost.mjs), so the view reads exactly the records and the part of each the Spend counts.
// A share that pays every attempt of its record shows the record's steps; a record split across descriptors
// (automation-review's analyze · hand · file attempts) or with no steps shows its share's cost as one
// '(not recorded)' step, so the steps of a run always add up to its share. Unknown stays null. Each run also carries its
// record's attempts (evidenceParts.mjs attemptView: kind, model, thinking effort) for the run Cost panel.
import { COST_SKILLS } from '../metrics/costSkills.mjs'
import { NOT_RECORDED, isTraced, stepView } from '../metrics/recordSteps.mjs'
import { TASK_SOURCES, taskShares } from '../metrics/taskCost.mjs'
import { sumOrNull } from './costStepsSession.mjs'
import { attemptView } from './evidenceParts.mjs'

const KEY = /^[A-Z][A-Z0-9_]*-\d+/
const METRICS_DIR = /\/metrics\/[^/]+$/
const runDirOf = (ref) => String(ref ?? '').replace(METRICS_DIR, '')
const keyOf = (runDir) => KEY.exec(String(runDir).split('/')[1] ?? '')?.[0] ?? null
const msOf = (seconds) => (Number.isFinite(seconds) ? seconds * 1000 : null)

// stamp skills → [{ runSkill, source }] for every cost key whose run skill is one of them.
const sourcesOf = (skills) => COST_SKILLS.filter((s) => skills.has(s.runSkill) && TASK_SOURCES[s.key]).map((s) => ({ runSkill: s.runSkill, source: TASK_SOURCES[s.key] }))

const isWhole = (share) => share.whole

// The record's model and its run's main thinking effort (context.effort, SPEC defect-verify-auto-mode A6): what a
// step that names neither ran on. Unknown stays null.
const recordModelOf = (row) => ({ model: row.model ?? null, effort: row.facts.context?.effort ?? null })

const notRecordedStep = (share) => ({
  name: NOT_RECORDED, status: null, group: 'unrecorded', phase: null, usd: share.costUsd,
  usdSource: share.costUsd === null ? null : share.row.facts.costSource ?? null, tokens: null, aiMs: null, wallMs: null, gateWaitMs: null, shared: false,
  ...recordModelOf(share.row),
})

const stepsOf = (share) => {
  const { steps, costSource } = share.row.facts
  const fallback = recordModelOf(share.row)
  return isWhole(share) && Array.isArray(steps) && steps.length ? steps.map((s) => stepView(s, costSource, fallback)) : [notRecordedStep(share)]
}

const totalsOf = (share, steps) => ({
  usd: share.costUsd, usdSource: share.costUsd === null ? null : share.row.facts.costSource ?? null,
  tokens: sumOrNull(steps.map((s) => s.tokens)), aiMs: sumOrNull(steps.map((s) => s.aiMs)),
  wallMs: msOf(share.elapsedSeconds), gateWaitMs: msOf(share.row.facts.gateWallSeconds), unpricedModels: [],
})

const runKeyOf = (row, runSkill) => (runSkill === row.facts.skill ? row.source.ref : `${row.source.ref}#${runSkill}`)

const runOf = (runSkill) => (share) => {
  const { row } = share
  const runDir = runDirOf(row.source?.ref)
  const steps = stepsOf(share)
  const traced = isWhole(share) && isTraced(row.facts.steps)
  return {
    runtime: row.facts.context?.runtime ?? null, runDir, runKey: runKeyOf(row, runSkill), key: row.facts.jiraKey ?? keyOf(runDir),
    sessionId: row.facts.context?.session_id ?? null, skill: runSkill, startedAt: row.date, taskType: row.facts.taskType, record: row.source?.ref ?? null, recordId: row.id,
    stepsFrom: traced ? 'trace' : 'none', reason: traced ? null : 'STEPS_NOT_RECORDED', sharedWith: [], totals: totalsOf(share, steps), steps,
    attempts: (row.facts.attempts ?? []).map(attemptView),
  }
}

/** rows: ledger rows; skills: the view's stamp skills; keep: the page filter → one run per record share. */
export const recordRuns = (rows, skills, keep) =>
  sourcesOf(skills).flatMap(({ runSkill, source }) => taskShares(source, rows, keep).map(runOf(runSkill)))
