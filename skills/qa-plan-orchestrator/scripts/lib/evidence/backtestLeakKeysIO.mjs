// The I/O edge the RETRIEVAL sites use: which keys make a wiki article
// post-release knowledge for this run.
//
// Reads the ledger phase 1 already wrote rather than re-resolving the tree.
// Phases 0 and 4.5 must agree with phase 1 about what was excluded, and a
// second live fetch could disagree with the first — the tree keeps growing,
// and a backtest whose exclusion set drifted mid-run is not one set of numbers.
//
// Degrades to "no filtering" only when the run is not a backtest at all. On a
// backtest whose ledger is missing or unreadable it falls back to the feature
// key alone and says so, because dropping the control silently is the one
// outcome that produces a leaky run indistinguishable from a clean one.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildLeakKeySet } from './backtestArticleFilter.mjs'
import { isBacktestRun } from './backtestCutoffEnv.mjs'

const EMPTY = new Set()

/**
 * I/O: the leak key set for this run — the feature under test plus every key
 * the cutoff excluded. An empty set means "filter nothing".
 *
 * @param {{featureId: string, runDir: string, task: object, log?: Function}} input
 * @returns {Promise<Set<string>>}
 */
export async function readBacktestLeakKeys({ featureId, runDir, task, log = console.log }) {
  if (!isBacktestRun(task)) return EMPTY
  const path = join(runDir, 'context', `backtest_cutoff_${featureId}.json`)
  try {
    const ledger = JSON.parse(await readFile(path, 'utf8'))
    return buildLeakKeySet({ featureId, excludedKeys: ledger?.excluded_keys ?? [] })
  } catch (error) {
    log(`[backtest] cutoff ledger unreadable at ${path} (${error?.message || error}) — falling back to the feature key alone. The wiki lane is filtered on ${featureId} ONLY; excluded-defect lessons may still be retrievable.`)
    return buildLeakKeySet({ featureId, excludedKeys: [] })
  }
}
