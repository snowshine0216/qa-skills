// The phase-1 entry point for the backtest cutoff: resolve the exclusions,
// write the ledger, and say out loud what mode the run is in.
//
// Kept out of phase1RequestBuilders so that file stays a prompt builder and
// this stays the one place that decides how a cutoff FAILURE is reported. That
// distinction matters more than it looks: an exclusion that quietly resolves to
// nothing produces a backtest that reads exactly like a clean one, so every
// degraded path here is loud, and the ledger records the degradation on disk
// rather than only on the console.
import { getJiraConfig } from '../../../../../lib/env.mjs'
import { resolveBacktestExclusions, writeBacktestCutoffArtifact } from './backtestCutoffIO.mjs'
import { isBacktestRun, resolveBacktestMode } from './backtestCutoffEnv.mjs'

const OFF = Object.freeze({
  status: 'off', rows: [], excludedKeys: [], includedKeys: [], unresolved: [],
  failures: [], asOf: null, excludeDefects: false,
})

/** Credentials, or null — a missing .env is a reportable state, not a crash. */
function jiraConfigOrNull() {
  try {
    return getJiraConfig()
  } catch {
    return null
  }
}

/** The one-line console report. A backtest run must never be silent. */
function announce(featureId, exclusions) {
  const mode = `as-of ${exclusions.asOf ?? '(none)'}, exclude-defects ${exclusions.excludeDefects ? 'yes' : 'no'}`
  if (exclusions.status === 'failed') {
    console.log(`PHASE_1_BACKTEST_CUTOFF_FAILED: ${featureId} (${mode}) — ${exclusions.failures.map((f) => f.reason).join('; ')}`)
    console.log('[phase1] BACKTEST INTEGRITY WARNING: no key was excluded because the tree could not be resolved. This run is NOT a clean backtest — do not score it as one.')
    return
  }
  console.log(`PHASE_1_BACKTEST_CUTOFF: ${featureId} (${mode}) — excluded ${exclusions.excludedKeys.length}: ${exclusions.excludedKeys.join(', ') || '(none)'}`)
  if (exclusions.unresolved.length > 0) {
    console.log(`[phase1] BACKTEST PARTIAL: ${exclusions.unresolved.join(', ')} retained without a creation date — not verified against the cutoff.`)
  }
}

/**
 * I/O: the exclusion set for this phase-1 dispatch, plus its on-disk ledger.
 *
 * Returns an inert `off` result on a normal run without touching Jira, so the
 * default path costs nothing and cannot fail.
 *
 * @param {{featureId: string, runDir: string, task: object, linkedKeys?: string[]}} input
 */
export async function resolvePhase1Exclusions({ featureId, runDir, task, linkedKeys = [] }) {
  if (!isBacktestRun(task)) return OFF
  const config = jiraConfigOrNull()
  const mode = resolveBacktestMode(task)
  const exclusions = config
    ? await resolveBacktestExclusions({ featureId, task, extraKeys: linkedKeys, config })
    : {
      ...OFF,
      status: 'failed',
      asOf: mode.asOf,
      excludeDefects: mode.excludeDefects,
      failures: [{ scope: 'credentials', reason: 'jira credentials absent — cannot resolve the feature tree' }],
    }
  announce(featureId, exclusions)
  try {
    await writeBacktestCutoffArtifact({ featureId, runDir, result: exclusions })
  } catch (error) {
    console.warn(`[phase1] backtest cutoff ledger not written (${error?.message || error})`)
  }
  return exclusions
}
