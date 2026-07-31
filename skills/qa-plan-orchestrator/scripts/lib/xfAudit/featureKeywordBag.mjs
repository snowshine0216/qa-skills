// Pure module: build a Set<string> of lowercased alphanumeric tokens from the
// enriched feature-context bundle. Conforms to ADR-0002 (token-bag rules).
// No fs, no env, no time. Deterministic.

import { tokenize } from '../../../../strategy-knowledge/scripts/lib/retrieval/tokenBagOverlap.mjs'

const KEYWORD_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'then',
  'a', 'an', 'of', 'to', 'in', 'on', 'is', 'are', 'be', 'as', 'or', 'by', 'it',
])

// Pure: drop all-digit tokens (bare numerics like Jira ids / row counts) and
// generic stopwords. A token with at least one letter is kept (e.g. "v26").
export function applyKeywordHygiene(tokens) {
  return (tokens || []).filter((t) => {
    if (/^\d+$/.test(t)) return false
    if (KEYWORD_STOPWORDS.has(t)) return false
    return true
  })
}

export const FEATURE_KEYWORD_SOURCE_CAPS = Object.freeze({
  source_family_analysis: 20_000,
  feature_summary: 2_000,
  feature_description: 8_000,
  phase4b_draft: 30_000,
  coverage_ledger: 30_000,
})

export const FEATURE_KEYWORD_FINAL_CAP = 400

// Fixed source order — the debug artifact's sources_used MUST be emitted in this order.
const SOURCE_ORDER = [
  'jira_labels',
  'jira_components',
  'source_family_analysis',
  'feature_summary',
  'feature_description',
  'phase4b_draft',
  'coverage_ledger',
]

function selectRankedKeywords(tokenStats) {
  return [...tokenStats.values()]
    .sort((left, right) =>
      left.sourcePriority - right.sourcePriority
      || right.frequency - left.frequency
      || left.token.localeCompare(right.token))
    .slice(0, FEATURE_KEYWORD_FINAL_CAP)
    .map(({ token }) => token)
    .sort()
}

/**
 * Build the keyword bag AND a per-source report that operators can read from
 * <runDir>/xf_feature_keyword_bag.json.
 *
 * @param {{
 *   jiraLabels?: string[],
 *   jiraComponents?: string[],
 *   phase1Keywords?: string | string[] | Set<string> | null,
 *   featureSummary?: string | null,
 *   featureDescription?: string | null,
 *   draftMarkdown?: string | null,
 *   coverageLedgerText?: string | null,
 * }} ctx
 * @returns {{
 *   keywords: string[],
 *   keyword_count: number,
 *   sources_used: Array<{ source: string, included: boolean, char_count: number, token_count_before_dedupe: number, path: string|null }>,
 * }}
 */
export function buildFeatureKeywordBagReport(ctx = {}) {
  const sourceContents = {
    jira_labels: { raw: (ctx.jiraLabels || []).join(' '), path: null, cap: null },
    jira_components: { raw: (ctx.jiraComponents || []).join(' '), path: null, cap: null },
    source_family_analysis: { raw: stringifyMaybe(ctx.phase1Keywords), path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.source_family_analysis },
    feature_summary: { raw: ctx.featureSummary || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.feature_summary },
    feature_description: { raw: ctx.featureDescription || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.feature_description },
    phase4b_draft: { raw: ctx.draftMarkdown || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.phase4b_draft },
    coverage_ledger: { raw: ctx.coverageLedgerText || '', path: null, cap: FEATURE_KEYWORD_SOURCE_CAPS.coverage_ledger },
  }

  const sources_used = []
  const tokenStats = new Map()

  for (const [sourcePriority, source] of SOURCE_ORDER.entries()) {
    const { raw, path, cap } = sourceContents[source]
    const truncated = cap == null ? raw : raw.slice(0, cap)
    const charCount = truncated.length
    const tokens = tokenize(truncated)
    sources_used.push({
      source,
      included: truncated.length > 0,
      char_count: charCount,
      token_count_before_dedupe: tokens.size,
      path,
    })
    const occurrences = applyKeywordHygiene(
      truncated.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean),
    )
    for (const token of occurrences) {
      const current = tokenStats.get(token) || { token, sourcePriority, frequency: 0 }
      tokenStats.set(token, {
        ...current,
        sourcePriority: Math.min(current.sourcePriority, sourcePriority),
        frequency: current.frequency + 1,
      })
    }
  }

  const capped = selectRankedKeywords(tokenStats)

  return {
    keywords: capped,
    keyword_count: capped.length,
    sources_used,
  }
}

/**
 * Back-compat: existing callers receive a Set<string>. Implemented in terms
 * of buildFeatureKeywordBagReport for a single source of truth.
 *
 * @param {object} ctx
 * @returns {Set<string>}
 */
export function buildFeatureKeywordBag(ctx = {}) {
  const report = buildFeatureKeywordBagReport(ctx)
  return new Set(report.keywords)
}

/**
 * AC-INPUTS-2: Resolve the Phase 4b draft path the auditor reads.
 * Wrapper around the canonical resolvePreviousDraftPath helper from
 * draftPaths/draftPathResolver.mjs (its physical home — batch-6 seam 6.0
 * repointed this off runPhase.mjs's former re-export, removed in batch 9).
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {object} task
 * @returns {Promise<string>}
 */
export async function resolvePhase4DraftPath(featureId, runDir, task) {
  const { resolvePreviousDraftPath } = await import('../draftPaths/draftPathResolver.mjs')
  return resolvePreviousDraftPath(task, runDir, 'phase4_5')
}

function stringifyMaybe(v) {
  if (v == null) return ''
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.join(' ')
  if (v instanceof Set) return [...v].join(' ')
  return ''
}
