// skills/qa-browser-test/scripts/lib/scenario-execution/invariantOracle.mjs
// Pure: invariant oracle — operation-class derivation, binding, runtime gate.
// No I/O. All functions are deterministic. (design §6.7 / §10 / §13)

// ─────────────────────────────────────────────────────────────
// B1 — deriveOperationClass
// Maps a matrix `operation` string to a stable operation_class slug.
// ─────────────────────────────────────────────────────────────

/**
 * Pure: map a scenario's matrix `operation` to an operation_class slug.
 * Lowercase; prefix rules: copy* → 'copy', duplicate → 'duplicate',
 * move* → 'move', format* → 'format'; fallback = kebab-slug.
 */
export function deriveOperationClass(operation) {
  const lower = (operation ?? '').toLowerCase().trim()
  if (lower.startsWith('copy')) return 'copy'
  if (lower.startsWith('duplicate')) return 'duplicate'
  if (lower.startsWith('move')) return 'move'
  if (lower.startsWith('format')) return 'format'
  return lower.replace(/\s+/g, '-')
}

// ─────────────────────────────────────────────────────────────
// B2 — deriveRuntimePredicate + bindInvariants
// ─────────────────────────────────────────────────────────────

const ASSOCIATION_KEYWORDS = /association|parity|target|remap/i
const COPY_MOVE_DUP_CLASSES = new Set(['copy', 'move', 'duplicate'])

/**
 * Pure: derive the runtime predicate name for a bound invariant.
 * If operation_class includes copy/move/duplicate AND pattern_id concerns
 * association/parity/target/remap → 'co_copied'; else → 'always'.
 */
export function deriveRuntimePredicate(invariant) {
  const classes = invariant?.operation_class ?? []
  const hasCopyMoveDup = classes.some(c => COPY_MOVE_DUP_CLASSES.has(c))
  if (hasCopyMoveDup && ASSOCIATION_KEYWORDS.test(invariant?.pattern_id ?? '')) {
    return 'co_copied'
  }
  return 'always'
}

/**
 * Pure: bind invariants to a scenario by operation_class.
 * Returns array of { ...invariant, runtime_predicate } for invariants whose
 * operation_class includes deriveOperationClass(scenario.operation).
 * Non-matching invariants are excluded. Does not mutate inputs.
 */
export function bindInvariants(scenario, invariants) {
  const opClass = deriveOperationClass(scenario?.operation ?? '')
  return (invariants ?? [])
    .filter(inv => (inv?.operation_class ?? []).includes(opClass))
    .map(inv => ({ ...inv, runtime_predicate: deriveRuntimePredicate(inv) }))
}

// ─────────────────────────────────────────────────────────────
// B3 — evaluateRuntimeGate
// The false-positive firewall. Fail-closed on unknown predicates.
// ─────────────────────────────────────────────────────────────

/**
 * Pure: evaluate whether the runtime gate allows the invariant assertion.
 * - 'always'       → true (unconditional)
 * - 'co_copied'    → runtimeFacts.co_copied === true
 * - 'group_not_lone' → runtimeFacts.group_vs_lone === 'group'
 * - unknown        → false (fail-closed: never assert an unknown gate)
 *
 * The lone-selector control: evaluateRuntimeGate('co_copied', {co_copied:false, group_vs_lone:'lone'})
 * returns false — the born-un-targeted case must NOT assert (§10/§13 "0 false defects on controls").
 */
export function evaluateRuntimeGate(predicateName, runtimeFacts) {
  switch (predicateName) {
    case 'always':
      return true
    case 'co_copied':
      return runtimeFacts?.co_copied === true
    case 'group_not_lone':
      return runtimeFacts?.group_vs_lone === 'group'
    default:
      return false
  }
}
