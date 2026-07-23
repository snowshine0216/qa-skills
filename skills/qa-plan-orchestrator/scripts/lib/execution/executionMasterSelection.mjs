// Task 6 (plan-constraints "Execution contract, scheduling, and run accounting"):
// pure master-coordinate selection for one campaign. The five-step order is
// normative: evidence-named surface -> changed behavior's authoring/trigger
// surface -> verified feasible/observable coordinate -> lowest setup/reset cost
// -> lexical tie-break, with SELECTED and REJECTED reasons both recorded.
// Non-master candidates become the campaign's canaries — they are never
// silently dropped and never substitute for the master. Pure — no I/O.

const trimmed = (value) => String(value ?? '').trim()

export const coordinateKey = (c) => (trimmed(c?.mode) ? `${trimmed(c?.surface)}/${trimmed(c.mode)}` : trimmed(c?.surface))

// A token list may name bare surfaces ('Library-Report') or full coordinates
// ('Library-Report/authoring'); either form matches the candidate.
const tokenMatches = (tokens, candidate) => (Array.isArray(tokens) ? tokens : []).some((token) => {
  const t = trimmed(token)
  return t !== '' && (t === candidate.surface || t === coordinateKey(candidate) || t.split('/')[0] === candidate.surface)
})

const costOf = (candidate, costs) => {
  const cost = costs?.[coordinateKey(candidate)] ?? costs?.[candidate.surface]
  return Number.isFinite(cost) ? cost : Number.POSITIVE_INFINITY
}

const SELECTION_RULES = Object.freeze([
  {
    label: 'evidence-named surface',
    rejection: 'not an evidence-named surface',
    hits: (pool, ev) => pool.filter((c) => tokenMatches(ev.evidenceNamed, c)),
  },
  {
    label: "changed behavior's authoring/trigger surface",
    rejection: "not the changed behavior's authoring/trigger surface",
    hits: (pool, ev) => pool.filter((c) => tokenMatches(ev.changedSurfaces, c)),
  },
  {
    label: 'verified feasible/observable coordinate',
    rejection: 'not a verified feasible/observable coordinate',
    hits: (pool, ev) => pool.filter((c) => tokenMatches(ev.verifiedCoordinates, c)),
  },
  {
    label: 'lowest setup/reset cost',
    rejection: 'higher setup/reset cost than the selected master',
    hits: (pool, ev) => {
      const minCost = Math.min(...pool.map((c) => costOf(c, ev.setupCosts)))
      return Number.isFinite(minCost) ? pool.filter((c) => costOf(c, ev.setupCosts) === minCost) : pool
    },
  },
])

const dedupeCoordinates = (candidates) => {
  const seen = new Set()
  return (Array.isArray(candidates) ? candidates : [])
    .map((c) => ({ surface: trimmed(c?.surface), mode: trimmed(c?.mode) }))
    .filter((c) => c.surface !== '' && !seen.has(coordinateKey(c)) && seen.add(coordinateKey(c)))
}

const rejectionRows = (pool, hits, reason) => pool
  .filter((c) => !hits.includes(c))
  .map((c) => ({ surface: c.surface, mode: c.mode, reason }))

// Pure fold over the five rules. A rule that matches nothing or everything
// discriminates nothing and is skipped; only NARROWING rules become the
// recorded selection reason, so the reason chain names exactly the evidence
// that decided the master.
function narrowByRules(unique, evidence) {
  return SELECTION_RULES.reduce((acc, rule) => {
    if (acc.pool.length <= 1) return acc
    const hits = rule.hits(acc.pool, evidence)
    if (hits.length === 0 || hits.length === acc.pool.length) return acc
    return {
      pool: hits,
      rejected: [...acc.rejected, ...rejectionRows(acc.pool, hits, rule.rejection)],
      applied: [...acc.applied, rule.label],
    }
  }, { pool: unique, rejected: [], applied: [] })
}

// Pure: one master (with selection_reason + rejected_coordinates) plus the
// non-master candidates in deterministic (lexical) order — the canary pool.
export function selectMasterCoordinate(candidates, evidence = {}) {
  const unique = dedupeCoordinates(candidates)
  if (unique.length === 0) return { master: null, canaries: [] }
  const narrowed = narrowByRules(unique, evidence)
  const sortedPool = [...narrowed.pool].sort((a, b) => coordinateKey(a).localeCompare(coordinateKey(b)))
  const [winner, ...lexicalRest] = sortedPool
  const rejected = [
    ...narrowed.rejected,
    ...lexicalRest.map((c) => ({ surface: c.surface, mode: c.mode, reason: 'lexically later coordinate — deterministic tie-break' })),
  ]
  const applied = lexicalRest.length > 0 ? [...narrowed.applied, 'lexical tie-break'] : narrowed.applied
  const master = {
    surface: winner.surface,
    mode: winner.mode,
    selection_reason: applied.length > 0 ? `selected by ${applied.join(' -> ')}` : 'sole candidate coordinate',
    rejected_coordinates: rejected,
  }
  const canaries = unique
    .filter((c) => coordinateKey(c) !== coordinateKey(winner))
    .sort((a, b) => coordinateKey(a).localeCompare(coordinateKey(b)))
  return { master, canaries }
}

// Deterministic first-match action-kind classifier (mirrors semanticId.mjs's
// classifyOracleKind shape). An explicit kind always wins over text rules.
const ACTION_KIND_RULES = [
  ['toggle-and-apply', /\b(toggle|check|uncheck|tick|untick|enable|disable)\b/i],
  ['input-and-apply', /\b(type|enter|input|fill|rename)\b/i],
  ['sort-or-reorder', /\b(sort|reorder|drag|move)\b/i],
  ['navigate', /\b(open|navigate|switch|go to|reopen|return)\b/i],
  ['save-or-apply', /\b(save|apply|submit|confirm)\b/i],
]

export function classifyActionKind(actionText, explicitKind = null) {
  const explicit = trimmed(explicitKind)
  if (explicit) return explicit
  const matched = ACTION_KIND_RULES.find(([, re]) => re.test(trimmed(actionText)))
  return matched ? matched[0] : 'interact'
}
