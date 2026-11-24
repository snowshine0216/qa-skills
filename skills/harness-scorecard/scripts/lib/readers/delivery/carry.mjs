// What a partial Jira read of one release keeps from the ledger (H2). Pure. A release receipt that is
// `partial` still retires every row of the release it did not emit (collector/families.mjs), so the reader
// carries the stored rows a failed search could not have re-emitted, the way prsRead.mjs carries PR rows:
// - the family or a defect search not complete → every stored delivery-defect row not emitted again;
// - the customer search not complete → every stored delivery-customer row not emitted again;
// - the family search not complete → a feature keeps its stored familyKeys (with any read now);
// - a feature's changelog unreadable → its stored transitions (so its first* instants stay too).
// A carried row is the stored row without its revision; an unchanged digest writes nothing.
import { DELIVERY_CUSTOMER_LANE } from './customers.mjs'
import { DELIVERY_DEFECT_LANE } from './defects.mjs'
import { DELIVERY_FEATURE_LANE } from './features.mjs'

const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const withoutRevision = ({ revision: _revision, ...row }) => row

export const allComplete = (searches) => searches.every((s) => s.status === 'complete')

const storedFeature = (stored, key) => stored.find((r) => r.lane === DELIVERY_FEATURE_LANE && r.facts?.key === key) ?? null

// The history a feature row is built from: the one read now, else (unreadable) the stored transitions.
export const historyOf = (read, stored) => {
  if (read.transitions) return read
  const facts = storedFeature(stored, read.key)?.facts
  return Array.isArray(facts?.transitions) ? { ...read, transitions: facts.transitions, reason: facts.transitionsReason ?? null } : read
}

// The family keys of a feature: the ones read now, plus the stored ones when the family read was partial.
export const familyKeysWith = (key, readKeys, stored, familyComplete) => {
  if (familyComplete) return readKeys
  const kept = storedFeature(stored, key)?.facts?.familyKeys
  return Array.isArray(kept) ? [...new Set([...readKeys, ...kept])].sort(byKey) : readKeys
}

const carriedOf = (stored, lane, emittedIds) =>
  stored.filter((r) => r.lane === lane && !emittedIds.has(r.id)).map(withoutRevision)

// stored: the release's stored rows; emitted: the rows read now; flags: which searches completed.
export const carriedJiraRows = ({ stored, emitted, defectsComplete, customersComplete }) => {
  const ids = new Set(emitted.map((r) => r.id))
  return [
    ...(defectsComplete ? [] : carriedOf(stored, DELIVERY_DEFECT_LANE, ids)),
    ...(customersComplete ? [] : carriedOf(stored, DELIVERY_CUSTOMER_LANE, ids)),
  ]
}
