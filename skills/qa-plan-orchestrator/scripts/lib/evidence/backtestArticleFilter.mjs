// PURE: the knowledge lane's half of the backtest cutoff — insertion point 3,
// and the leak that survives the other two.
//
// `qa-plan-gap-miner`'s default mode mines cross-functional pattern articles
// from a feature's QA plan AND ITS DEFECT REPORT, writing them to
// `knowledge/cross_functional/`. Phase 4.5's XF reservoir then retrieves them,
// and phase 0's wiki retrieval can return domain/operational articles compiled
// from the feature's own earlier runs. So a backtest scrubbed clean at phase 1
// can still be handed the same defects' lessons, laundered through the wiki.
//
// The scan reads the WHOLE article, not one field. The 43 XF articles already
// on disk carry no structured provenance — only a free-text `source_evidence`
// line naming the defects a pattern was mined from — so a filter keyed to
// `source_feature` alone would do nothing for the corpus that exists today,
// which is exactly the corpus a backtest run reads. New articles get the
// structured field too (see qa-plan-gap-miner's transformer); this scan is what
// makes the control retroactive.
//
// Word-boundary matched, never a bare substring: `BCIN-8194` must not match
// `BCIN-81940`, which is a different issue.

const normalizeKey = (value) => String(value ?? '').replace(/`/g, '').trim().toUpperCase()

/** Pure: every key whose mention makes an article post-release knowledge. */
export function buildLeakKeySet({ featureId, excludedKeys = [] }) {
  return new Set([featureId, ...(excludedKeys ?? [])].map(normalizeKey).filter(Boolean))
}

/** Pure: `key` appears in `text` as a whole token. */
function mentions(text, key) {
  // Jira keys are `ABC-123`; the boundary that matters is a trailing digit or
  // a leading alphanumeric, neither of which \b alone excludes.
  return new RegExp(`(^|[^A-Z0-9-])${key}(?![0-9A-Z-])`, 'i').test(text)
}

/**
 * Pure: does this article carry knowledge from after the replay date.
 *
 * @returns {{leaks: boolean, matchedKeys: string[]}}
 */
export function articleLeaksBacktest(article, leakKeys) {
  if (!article || leakKeys.size === 0) return { leaks: false, matchedKeys: [] }
  const text = [article.slug, article.title, article.body].filter(Boolean).join('\n')
  const matchedKeys = [...leakKeys].filter((key) => mentions(text, key))
  return { leaks: matchedKeys.length > 0, matchedKeys }
}

/**
 * Pure: the retained articles, plus a REPORT of every one withheld.
 *
 * The dropped list is not optional bookkeeping. A backtest whose reservoir was
 * quietly thinner scores better for a reason nothing on the record explains,
 * and that is the same class of silent difference the cutoff itself exists to
 * make visible.
 */
export function filterBacktestLeakedArticles(articles, leakKeys) {
  if (!Array.isArray(articles) || leakKeys.size === 0) return { articles, dropped: [] }
  const dropped = []
  const kept = articles.filter((article) => {
    const { leaks, matchedKeys } = articleLeaksBacktest(article, leakKeys)
    if (leaks) dropped.push({ slug: article?.slug ?? '(unknown)', matchedKeys })
    return !leaks
  })
  return { articles: kept, dropped }
}
