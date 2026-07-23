// Pure: the qa-browser-test v2 iteration/base check identity (ADR 0024 decision 8 / plan D7).
// A SHA-256 fingerprint over the coverage-contract version plus the exact source/unit/
// dimension/value tuple. Reordering unrelated members never changes any one member's own
// id (each id is a pure function of its own five inputs, computed independently of any
// sibling); a content change (any one of the five fields) always changes it.
import { createHash } from 'node:crypto'

export function buildCheckId({ contractVersion, sourceId, unitId, dimension, value }) {
  const canonical = JSON.stringify({ contractVersion, sourceId, unitId, dimension, value })
  return createHash('sha256').update(canonical).digest('hex')
}

// Pure: the qa-browser-test v2 ACCEPTANCE check identity (fix A3 part 2, Task 7). A
// SHA-256 fingerprint over the coverage-contract version plus the exact unit/action/
// expected tuple — deliberately including a `check_kind` discriminator in the hashed
// payload so an acceptance check and an iteration check built from coincidentally
// identical field values (unlikely, but not impossible) can never collide on the same
// id. NEVER a `<unit-id>--ac` scheme: that would let two distinct (action, expected)
// steps on one unit silently overwrite each other's id instead of colliding on
// content, which is the exact signal buildAcceptanceChecks needs to detect and dedup
// a genuinely duplicated step (see acceptanceChecks.mjs's collectAcceptanceSteps).
export function buildAcceptanceCheckId({ contractVersion, unitId, action, expected }) {
  const canonical = JSON.stringify({ check_kind: 'acceptance', contractVersion, unitId, action, expected })
  return createHash('sha256').update(canonical).digest('hex')
}
