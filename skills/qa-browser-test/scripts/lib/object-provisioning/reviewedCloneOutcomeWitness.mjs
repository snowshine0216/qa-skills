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

function observations(reviewed, components) {
  const baseline = new Set((reviewed.components ?? []).map(canonicalLeanJson))
  return components.map((row) => ({ row, fresh: Boolean(admitted({ components: [row] })),
    reviewed: baseline.has(canonicalLeanJson(row)) }))
}

function precursor(aggregate, reviewed, prefix, live) {
  // Reviewed legacy observations may survive verbatim but cannot be invented as
  // fresh creator output. Fresh wrappers go through the real creator gate.
  if (prefix.some((item) => !item.fresh && !item.reviewed)) return null
  const fresh = prefix.filter((item) => item.fresh).map((item) => item.row)
  return fresh.length ? commit(aggregate, reviewed.name, { components: fresh }, live) : aggregate
}

/** Pure inverse of the last clone commit: every retained-prefix/incoming-suffix
 * split, never a component-name partition. The actual reducers prove order,
 * baseline retention, metadata, identity folding and the completeness overlay.
 * O(n² + nb) work, O(n+b) working space, no history/subset search. */
export function findCloneOutcomeWitness({ aggregate, reviewed, live }) {
  const components = live.components ?? []
  const rows = observations(reviewed, components)
  for (let split = 0; split <= components.length; split += 1) {
    const prior = precursor(aggregate, reviewed, rows.slice(0, split), live)
    if (!prior) continue
    const suffix = components.slice(split)
    const results = suffix.length ? [{ components: suffix }] : scalarResults()
    for (const result of results) {
      const candidate = commit(prior, reviewed.name, result, live)
      if (candidate && equal(outcome(findNamedEntry(candidate, reviewed.name)), outcome(live))) return candidate
    }
  }
  return null
}
