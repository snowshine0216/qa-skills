// Pure module: build a Set<string> of lowercased alphanumeric tokens from
// Jira labels, components, and Phase 1 source-family-analysis keywords.
// Conforms to ADR-0002 (token-bag rules) — uses tokenize() from strategy-knowledge.
// No fs, no env, no time read. Deterministic.

import { tokenize } from '../../../strategy-knowledge/scripts/lib/tokenBagOverlap.mjs'

/**
 * @param {{
 *   jiraLabels?: string[],
 *   jiraComponents?: string[],
 *   phase1Keywords?: string | string[] | Set<string> | null,
 * }} ctx
 * @returns {Set<string>}
 */
export function buildFeatureKeywordBag(ctx = {}) {
  const labelsTokens = tokenize(ctx.jiraLabels || [])
  const componentsTokens = tokenize(ctx.jiraComponents || [])
  const phase1Tokens = tokenize(ctx.phase1Keywords || null)
  return new Set([...labelsTokens, ...componentsTokens, ...phase1Tokens])
}

/**
 * AC-INPUTS-2: Resolve the Phase 4b draft path the auditor reads.
 * Wrapper around the canonical resolvePreviousDraftPath helper from runPhase.mjs.
 * Phase 4.5's "previous draft" is `phase4b`; the previousMap entry was added in Task 3.
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {object} task  — workflow state's task object
 * @returns {Promise<string>}
 */
export async function resolvePhase4DraftPath(featureId, runDir, task) {
  const { resolvePreviousDraftPath } = await import('./runPhase.mjs')
  return resolvePreviousDraftPath(task, runDir, 'phase4_5')
}
