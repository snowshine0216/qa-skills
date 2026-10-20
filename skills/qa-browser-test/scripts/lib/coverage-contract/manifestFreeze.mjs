import { checkpointPresentationSha256 } from '../test-plan/checkpointPresentation.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
// Pure: freeze a manifest content-addressably (ADR 0024 decision 1 / plan D1) and
// decide which prior check results survive a fresh manifest regeneration (decision 9).
// A manifest revision is never mutated in place — freezeManifest always computes a
// fresh hash from the manifest's current content; a source or fixture change therefore
// yields a new content_hash rather than an in-place edit.
//
// Schema-version-agnostic by design (fix A3 part 1, Task 6): canonicalStringify sorts
// every object's own keys recursively, so whether a manifest carries
// `manifest_schema_version` (buildManifest, schema v2+) or omits it entirely
// (buildManifestLegacy / any manifest frozen before this field existed, schema v1)
// changes nothing about HOW this file hashes it — freezeManifest never needs to know
// which builder produced its input. manifestBuilder.mjs owns picking the field; this
// module only ever hashes whatever shape it is handed.
import { createHash } from 'node:crypto'
import { isV2UnitId } from './executionUnitId.mjs'

// Stable error codes for the freeze-time unit-id gate — exported so callers branch on
// `error.code` rather than string-matching the message (same pattern as
// manifestReconcile.mjs's UNIT_NOT_IN_MANIFEST and v2ManifestGuard.mjs's
// V2_MANIFEST_REQUIRED).
export const MANIFEST_UNIT_ID_INVALID = 'MANIFEST_UNIT_ID_INVALID'
export const MANIFEST_UNIT_ID_DUPLICATE = 'MANIFEST_UNIT_ID_DUPLICATE'

function freezeError(code, message) {
  const error = new Error(`${code}: ${message}`)
  error.code = code
  return error
}

// Pure: ids appearing more than once, each named once, in first-occurrence order.
function duplicateIds(ids) {
  const seen = new Set()
  const repeated = new Set()
  for (const id of ids) {
    if (seen.has(id)) repeated.add(id)
    seen.add(id)
  }
  return [...repeated]
}

// Pure: deterministic serialization — object keys are sorted recursively so the hash
// depends only on content, never incidental key-insertion order; array order is
// preserved because declaration order is semantically meaningful (first-order dedup).
function canonicalStringify(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

// Pure: the freeze-time unit-id gate (final-review findings 1 and 4). Freezing is the
// last moment before a manifest becomes the run's immutable unit-identity authority, so
// it is where the two identity invariants have to hold:
//   1. every id satisfies isV2UnitId — an id the grammar does not recognize is invisible
//      to every V2_MANIFEST_REQUIRED guard, which reads the v2 signal through exactly
//      that predicate (v2ManifestGuard.mjs). The grammar is now total over
//      buildExecutionUnitId, so this can only fire on a hand-edited or foreign manifest;
//      it is the backstop that keeps the two definitions from silently drifting apart.
//   2. ids are unique — a repeated `Applies to:` coordinate (planGrammar.mjs warns
//      `duplicate_matrix_tuple` but never rejects) otherwise yields two identical units,
//      an inflated expected_counts.browser_units, and a double-materialized projection.
// Fail closed: the operator's fix is a one-line plan edit, and a run frozen on a broken
// identity set mis-reports coverage for its whole lifetime.
// The id-GRAMMAR check is v2-only: a coverage-contract v3 manifest names its units
// by campaign, not by the `scenario-NN--<surface>--<mode>` coordinate, and imposing
// the v2 grammar on it would reject every valid v3 freeze. Uniqueness below is
// version-independent — a repeated id corrupts counts and projection in any schema.
function assertFreezableUnitIds(executionUnits, contractVersion) {
  const ids = (executionUnits || []).map((unit) => unit?.id)

  const invalid = contractVersion === 3 ? [] : ids.filter((id) => !isV2UnitId(id))
  if (invalid.length > 0) {
    throw freezeError(MANIFEST_UNIT_ID_INVALID,
      `execution_units[].id must match the v2 grammar scenario-NN--<surface>--<mode>: ${JSON.stringify(invalid)}`)
  }

  // Only DEFINED ids participate in the uniqueness check. A v3 manifest keys its
  // units elsewhere, so several units legitimately carry no `id` — treating those
  // absent ids as "duplicates of each other" would reject every v3 freeze.
  const duplicates = duplicateIds(ids.filter((id) => id !== null && id !== undefined))
  if (duplicates.length > 0) {
    throw freezeError(MANIFEST_UNIT_ID_DUPLICATE,
      `execution_units[].id must be unique — repeated ${JSON.stringify(duplicates)}. `
      + 'A duplicated id comes from an "Applies to:" line declaring the same surface/mode coordinate twice; '
      + 'remove the repeat from the plan and regenerate.')
  }
}

export function freezeManifest(manifest) {
  assertFreezableUnitIds(manifest?.execution_units, manifest?.coverage_contract_version)
  const { content_hash: _dropped, ...rest } = manifest
  const hash = createHash('sha256').update(canonicalStringify(rest)).digest('hex')
  return { ...manifest, content_hash: hash }
}

// Pure: a prior check result carries forward only when its own check still exists in
// the new manifest AND its fixture/env-build/contract fingerprint fields match the new
// manifest exactly (plan D7 / D9 — "check, fixture, environment/build, and
// execution-contract fingerprints"). No fuzzy matching; a mismatch on any dimension
// drops the result (it must replay).
export function carryForwardResults(newManifest, priorResults, { checkpointPresentation = null } = {}) {
  const checksById = new Map((newManifest.checks || []).map((check) => [check.check_id, check]))
  const envKey = JSON.stringify(newManifest.env_build_identity ?? null)

  return (priorResults || []).filter((result) => {
    const check = checksById.get(result.check_id)
    if (!check) return false
    const entry = checkpointPresentation?.entries.find((e) => e.check_id === check.check_id && e.unit_id === check.unit_id)
    if ((result.checkpoint_presentation_sha256 ?? null) !== (checkpointPresentation ? checkpointPresentationSha256(checkpointPresentation) : null)) return false
    if ((result.checkpoint_description_sha256 ?? null) !== (entry ? sha256Bytes(entry.text) : null)) return false
    const fixtureMatches = (result.fixture_name ?? null) === (check.fixture_name ?? null)
    const envMatches = JSON.stringify(result.env_build_identity ?? null) === envKey
    const contractMatches = result.contract_version === newManifest.coverage_contract_version
    return fixtureMatches && envMatches && contractMatches
  })
}
