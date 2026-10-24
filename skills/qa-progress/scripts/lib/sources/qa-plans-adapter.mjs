// Feature-testing source (addendum A2): reads the local qa-plans tree through the shared read-only reader.
import { readRunsInWindow, summarizeRuns } from '../../../../../lib/qa-plans/run-reader/readRuns.mjs'

export const QA_PLANS_UNCONFIGURED_ACTION = 'Set QA_PLANS_ROOT (environment or the shared .env) to the qa-plans checkout.'
const unconfigured = { status: 'unavailable', runs: [], skipped: [], error: { status: null, code: 'SOURCE_UNCONFIGURED' } }

// One member per run in the window; a member carries its own summary so reports can aggregate any subset.
const memberOf = run => ({ issueId: `${run.feature}/${run.name}`, key: `${run.feature}/${run.name}`, feature: run.feature,
  run: run.name, sourcePath: run.sourcePath, startedAt: run.startedAt, runState: run.runState.status,
  inProgress: run.inProgress, summary: summarizeRuns([run]) })

export function qaPlansRead(root) {
  if (!root) return async () => unconfigured
  return async window => {
    try {
      const { runs, skipped } = await readRunsInWindow(root, window)
      return { status: 'complete', runs: runs.map(memberOf), skipped }
    } catch (error) {
      return { status: 'failed', runs: [], skipped: [], error: { status: null, code: 'QA_PLANS_ROOT_UNREADABLE', message: error.message } }
    }
  }
}
