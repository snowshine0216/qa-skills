// Cost by step for one function (SPEC-verify-areview-cost §4.1, §4.4; SPEC-records-only T38). Pure and
// generic: the function's stamp skills pick the task-metric records its Spend sums (recordRuns.mjs), inside
// the page filter, so the steps add up to the Spend over the same records. Per step (costStepRows.mjs;
// grouped into stage rows when the view has a stageOf): runs, tokens, USD, its sources and time, in first-seen
// order, then "(between steps)" and "(not recorded)" (a backfilled record with no per-step split, a shared
// session's part, or a record with no steps), each as its record says. Records have no session to reconcile, so
// `sessions` is empty and `rateAsOf` null. Unknown stays unknown: one null value nulls its sum, never 0.
import { rowPredicate } from '../metrics/filters.mjs'
import { stagedStepRows, traceStepRows } from './costStepRows.mjs'
import { recordRuns } from './recordRuns.mjs'

const newestFirst = (a, b) => String(b.startedAt ?? '').localeCompare(String(a.startedAt ?? '')) || String(a.runKey).localeCompare(String(b.runKey))

// rows: ledger rows; skills: the function's stamp skills (functions.mjs costStepSkillsOf); filter: the page
// filter; stageOf(skill, step) and stages (optional, costStepViews.mjs): group the steps into stages.
// byTicket (optional): each flat step row also lists one row per Jira key (Defect verify, SPEC defect-verify-auto-mode C6).
export const costSteps = (rows, { skills, filter = {}, stageOf = null, stages = [], byTicket = false }) => {
  const runs = recordRuns(rows, skills, rowPredicate(filter)).map((run) => ({ ...run, stage: stageOf ? stageOf(run.skill, null) : null }))
  const steps = stageOf ? stagedStepRows(runs, { stageOf, stages }) : traceStepRows(runs, { byTicket })
  return { steps, runs: [...runs].sort(newestFirst), sessions: [], rateAsOf: null }
}
