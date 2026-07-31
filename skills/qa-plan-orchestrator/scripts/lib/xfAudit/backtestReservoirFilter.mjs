// Phase 4.5's half of the backtest cutoff — insertion point 3, the leak that
// survives phase 1.
//
// qa-plan-gap-miner's default mode mines cross-functional articles from a
// feature's QA plan AND its defect report. So a run whose phase-1 evidence was
// scrubbed of post-cutoff defects can still be handed those same defects'
// lessons here, laundered through the wiki. Filtering only phase 1 closes the
// front door and leaves this one open.
//
// Inert on a normal run: `readBacktestLeakKeys` returns an empty set unless the
// run carries a backtest stamp.
import { readBacktestLeakKeys } from '../evidence/backtestLeakKeysIO.mjs'
import { filterBacktestLeakedArticles } from '../evidence/backtestArticleFilter.mjs'

/**
 * I/O: the retrieval result with post-cutoff articles removed, each withheld
 * article NAMED in the log.
 *
 * The naming is not decoration. A backtest whose reservoir was quietly thinner
 * scores better for a reason nothing on the record explains — the same class of
 * invisible difference the cutoff exists to make visible.
 */
export async function applyBacktestArticleFilter({ retrieved, featureId, runDir, task, log }) {
  const leakKeys = await readBacktestLeakKeys({ featureId, runDir, task, log })
  if (leakKeys.size === 0) return retrieved
  const { articles, dropped } = filterBacktestLeakedArticles(retrieved.articles || [], leakKeys)
  for (const entry of dropped) {
    log(`[phase4.5] BACKTEST: XF article withheld — ${entry.slug} names ${entry.matchedKeys.join(', ')}`)
  }
  log(`[phase4.5] BACKTEST: reservoir filtered ${dropped.length} of ${(retrieved.articles || []).length} article(s) as post-cutoff knowledge`)
  return { ...retrieved, articles, backtestDroppedArticles: dropped }
}
