// Feature-testing source (addendum A2): reads the local qa-plans tree through the shared read-only reader.
import { readRunsInWindow, summarizeRuns } from '../../../../../lib/qa-plans/run-reader/readRuns.mjs'

export const QA_PLANS_UNCONFIGURED_ACTION = 'Set QA_PLANS_ROOT (environment or the shared .env) to the qa-plans checkout.'
const unconfigured = { status: 'unavailable', runs: [], skipped: [], error: { status: null, code: 'SOURCE_UNCONFIGURED' } }

// One member per run in the window; a member carries its own summary so reports can aggregate any subset.
const memberOf = run => ({ issueId: `${run.feature}/${run.name}`, key: `${run.feature}/${run.name}`, feature: run.feature,
  run: run.name, lineage: run.lineage, candidateEvidence: run.candidateEvidence, sourcePath: run.sourcePath, startedAt: run.startedAt, runState: run.runState.status,
  inProgress: run.inProgress, summary: summarizeRuns([run]) })

// Daily TC totals require one coherent All row; the shared/general summary
// keeps its historical fallback behavior for existing consumers.
function validTcSummary(run) {
  const totals = run.summary.filter(row => row.priority === 'All')
  if (totals.length !== 1) return false
  const row = totals[0]
  const keys = ['pass', 'fail', 'blocked', 'notRun', 'total']
  return keys.every(key => Number.isSafeInteger(row[key]) && row[key] >= 0) &&
    row.pass + row.fail + row.blocked + row.notRun === row.total
}

export function qaPlansRead(root, { requireSummary = false } = {}) {
  if (!root) return async () => unconfigured
  return async window => {
    try {
      const { runs, skipped } = await readRunsInWindow(root, window)
      const invalid = requireSummary ? runs.filter(run => !validTcSummary(run)) : []
      const admitted = runs.filter(run => !invalid.includes(run))
      const summaryGaps = invalid.map(run => ({ sourcePath: run.sourcePath,
        error: 'Missing, duplicate or inconsistent Summary All TC totals.' }))
      return { status: 'complete', runs: admitted.map(memberOf), skipped: [...skipped, ...summaryGaps] }
    } catch (error) {
      return { status: 'failed', runs: [], skipped: [], error: { status: null, code: 'QA_PLANS_ROOT_UNREADABLE', message: error.message } }
    }
  }
}
