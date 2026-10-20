import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { assessCommitResult, checkComponentAwareResult } from '../unit-commit/commitResultValidation.mjs'
import { buildObjectEntryFields } from '../unit-commit/commitObjectManifestSync.mjs'
import { updateEntryStatus } from './objectsManifest.mjs'
import { findNamedEntry, mergeCloneCommitFields, overlayNamedEntry } from './cloneRecipe.mjs'

const equal = (a, b) => canonicalLeanJson(a) === canonicalLeanJson(b)
const OUTCOME_KEYS = ['status', 'created', 'errors', 'components', 'object_id', 'result_path', 'attempts', 'last_attempt_at']
const outcome = (entry) => Object.fromEntries(OUTCOME_KEYS.filter((key) => Object.hasOwn(entry, key)).map((key) => [key, entry[key]]))
const scalarResults = () => [
  ...['pending', 'in_progress', 'created', 'partial', 'failed', 'out_of_scope'].map((status) => ({ status })),
  { status: 'blocked', status_reason: { code: 'RETRY_EXHAUSTED' } },
]

function admitted(result) {
  const assessment = assessCommitResult(result, 'object')
  const validation = checkComponentAwareResult(result)
  return assessment.isValid && validation.ok ? { ...assessment, status: validation.status } : null
}

function commit(aggregate, name, result, live) {
  const checked = admitted(result)
  if (!checked) return null
  const fields = buildObjectEntryFields({ unitId: name, result, objectStatus: checked.status,
    canonicalErrors: live.errors, attempt: live.attempts, hasComponents: checked.hasComponents, lastAttemptAt: live.last_attempt_at })
  const next = updateEntryStatus(aggregate, name, fields)
  const entry = findNamedEntry(next, name)
  return overlayNamedEntry(next, name, mergeCloneCommitFields({ entry, result, fields: {} }))
}

/** Pure inverse with two boundaries: C = P ++ S and P = B ++ F.
 * The actual reducers retain B; only the exact fresh arrays F and S are
 * submitted. Equal bytes never imply a reviewed row was untouched.
 * O(n²(n+b)) component work, O(n+b) space; no history/subset search. */
export function findCloneOutcomeWitness({ aggregate, reviewed, live }) {
  const components = live.components ?? []
  for (let outer = 0; outer <= components.length; outer += 1) {
    const suffix = components.slice(outer)
    const results = suffix.length ? [{ components: suffix }] : scalarResults()
    for (let inner = 0; inner <= outer; inner += 1) {
      const fresh = components.slice(inner, outer)
      const prior = fresh.length ? commit(aggregate, reviewed.name, { components: fresh }, live) : aggregate
      if (!prior) continue
      for (const result of results) {
        const candidate = commit(prior, reviewed.name, result, live)
        if (candidate && equal(outcome(findNamedEntry(candidate, reviewed.name)), outcome(live))) return candidate
      }
    }
  }
  return null
}
