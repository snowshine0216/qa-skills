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

export function freezeManifest(manifest) {
  const { content_hash: _dropped, ...rest } = manifest
  const hash = createHash('sha256').update(canonicalStringify(rest)).digest('hex')
  return { ...manifest, content_hash: hash }
}

// Pure: a prior check result carries forward only when its own check still exists in
// the new manifest AND its fixture/env-build/contract fingerprint fields match the new
// manifest exactly (plan D7 / D9 — "check, fixture, environment/build, and
// execution-contract fingerprints"). No fuzzy matching; a mismatch on any dimension
// drops the result (it must replay).
export function carryForwardResults(newManifest, priorResults) {
  const checksById = new Map((newManifest.checks || []).map((check) => [check.check_id, check]))
  const envKey = JSON.stringify(newManifest.env_build_identity ?? null)

  return (priorResults || []).filter((result) => {
    const check = checksById.get(result.check_id)
    if (!check) return false
    const fixtureMatches = (result.fixture_name ?? null) === (check.fixture_name ?? null)
    const envMatches = JSON.stringify(result.env_build_identity ?? null) === envKey
    const contractMatches = result.contract_version === newManifest.coverage_contract_version
    return fixtureMatches && envMatches && contractMatches
  })
}
