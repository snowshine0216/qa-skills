// Pure env predicate (Fix 1): Phase 0 draft promotion is ON by default and
// disabled when STRATEGY_KNOWLEDGE_AUTO_PROMOTE is a falsy string. No I/O.

const FALSY = new Set(['false', '0', 'off', 'no'])

/**
 * @param {Record<string, string|undefined>} env
 * @returns {boolean}
 */
export function isKnowledgePromoteEnabled(env = {}) {
  const raw = String(env.STRATEGY_KNOWLEDGE_AUTO_PROMOTE ?? '').trim().toLowerCase()
  if (raw === '') return true
  return !FALSY.has(raw)
}
