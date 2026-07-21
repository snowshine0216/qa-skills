// Extracted from xfAuditTransformer.mjs when it exceeded 200 LOC.
// Pure: merges XF scenarios into canonical plan sections. No fs, no LLM.

import { CANONICAL_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs'
import { escapeRegex } from '../qaPlanGrammar/regexEscape.mjs'

// Re-exported for backward compatibility — this used to be escapeRegex's
// physical home. New code should import it from regexEscape.mjs directly.
export { escapeRegex }

function renderScenarioBlock(s) {
  const priority = s.priority || 'P2'
  return `        * ${priority} ${s.title}\n          ${(s.body || '').replace(/\n/g, '\n          ')}\n`
}

/**
 * AC-TRANSFORM-7: Merge scenarios into the matching canonical layer.
 * Skips entries with target_category === 'cross-cut AC' (handled elsewhere).
 *
 * @param {string} draftMarkdown
 * @param {Object<string, Array<{priority:string,title:string,body:string}>>} scenariosByCategory
 * @returns {string} new draft markdown
 */
export function mergeInjections(draftMarkdown, scenariosByCategory) {
  let result = draftMarkdown
  for (const [category, scenarios] of Object.entries(scenariosByCategory)) {
    if (category === 'cross-cut AC' || !scenarios || scenarios.length === 0) continue
    const block = scenarios.map(renderScenarioBlock).join('')
    const re = new RegExp(`(^##\\s+${escapeRegex(category)}\\s*$)`, 'm')
    const match = re.exec(result)
    if (match) {
      // Insert before next ## heading or at EOF.
      const after = result.slice(match.index + match[0].length)
      const next = after.search(/\n##\s/)
      const insertAt = next === -1 ? result.length : match.index + match[0].length + next
      result = `${result.slice(0, insertAt)}\n${block}${result.slice(insertAt)}`
    } else {
      result = insertCanonicalSection(result, category, block)
    }
  }
  return result
}

export function insertCanonicalSection(draft, category, block) {
  const idx = CANONICAL_TOP_LAYERS.indexOf(category)
  if (idx === -1) return `${draft}\n## ${category}\n\n${block}`
  // Walk backwards to find the nearest preceding canonical layer that exists in the draft.
  for (let i = idx - 1; i >= 0; i--) {
    const prev = CANONICAL_TOP_LAYERS[i]
    const re = new RegExp(`(^##\\s+${escapeRegex(prev)}\\s*$)`, 'm')
    const m = re.exec(draft)
    if (m) {
      const after = draft.slice(m.index + m[0].length)
      const next = after.search(/\n##\s/)
      const insertAt = next === -1 ? draft.length : m.index + m[0].length + next
      return `${draft.slice(0, insertAt)}\n\n## ${category}\n\n${block}${draft.slice(insertAt)}`
    }
  }
  // No preceding anchor — try forward.
  for (let i = idx + 1; i < CANONICAL_TOP_LAYERS.length; i++) {
    const next = CANONICAL_TOP_LAYERS[i]
    const re = new RegExp(`(^##\\s+${escapeRegex(next)}\\s*$)`, 'm')
    const m = re.exec(draft)
    if (m) {
      return `${draft.slice(0, m.index)}## ${category}\n\n${block}\n${draft.slice(m.index)}`
    }
  }
  // No anchors at all — append at EOF.
  return `${draft}\n## ${category}\n\n${block}`
}
