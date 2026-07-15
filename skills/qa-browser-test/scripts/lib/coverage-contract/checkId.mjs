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
