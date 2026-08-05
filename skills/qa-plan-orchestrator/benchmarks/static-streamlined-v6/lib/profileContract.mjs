import { createHash } from 'node:crypto'

export const SOURCE_SNAPSHOT_SHA256 = '494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0'
export const TEMPLATE_SHA256 = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'

export const CALL_SEQUENCES = Object.freeze({
  'static-s4': Object.freeze(['coverage_spine', 'coverage_package', 'unified_audit', 'final_refactor']),
  'static-s5': Object.freeze(['coverage_spine', 'coverage_ledger', 'canonical_draft', 'unified_audit', 'final_refactor']),
  'static-s6': Object.freeze(['coverage_spine', 'coverage_ledger', 'canonical_draft', 'coverage_xf_audit', 'checkpoint_quality_audit', 'final_refactor']),
})

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const canonicalJson = (value) => JSON.stringify(value, Object.keys(value).sort())
const positiveInteger = (value) => Number.isInteger(value) && value > 0
const hexDigest = (value) => /^[a-f0-9]{64}$/.test(value)

export function canonicalPromptBundle(callSequence, prompts) {
  return Buffer.concat(callSequence.flatMap((call) => {
    const prompt = prompts[call]
    if (typeof prompt !== 'string') throw new Error(`missing prompt: ${call}`)
    return [Buffer.from(`${call.length}:${call}\n`), Buffer.from(`${Buffer.byteLength(prompt)}:${prompt}\n`)]
  }))
}

export function profileSha256(profile) {
  const { profile_sha256, ...identity } = profile
  return sha256(canonicalJson(identity))
}

export function buildProfile({ profileId, profileRevision, cohortGeneration, prompts, matrixRegistryBytes }) {
  const callSequence = CALL_SEQUENCES[profileId]
  if (!callSequence) throw new Error(`unknown profile: ${profileId}`)
  const profile = {
    profile_schema_version: 1,
    profile_id: profileId,
    profile_revision: profileRevision,
    cohort_generation: cohortGeneration,
    call_sequence: [...callSequence],
    call_budget: callSequence.length,
    source_snapshot_sha256: SOURCE_SNAPSHOT_SHA256,
    template_sha256: TEMPLATE_SHA256,
    prompt_bundle_sha256: sha256(canonicalPromptBundle(callSequence, prompts)),
    matrix_registry_version: 1,
    matrix_registry_sha256: sha256(matrixRegistryBytes),
  }
  return Object.freeze({ ...profile, profile_sha256: profileSha256(profile) })
}

export function validateProfile(profile) {
  const violations = []
  const expectedCalls = CALL_SEQUENCES[profile?.profile_id]
  if (profile?.profile_schema_version !== 1) violations.push('profile schema version must be 1')
  if (!expectedCalls) violations.push('profile id is not a supported static profile')
  if (!positiveInteger(profile?.profile_revision)) violations.push('profile revision must be a positive integer')
  if (!positiveInteger(profile?.cohort_generation)) violations.push('cohort generation must be a positive integer')
  if (expectedCalls && JSON.stringify(profile.call_sequence) !== JSON.stringify(expectedCalls)) violations.push(`call sequence does not match ${profile.profile_id}`)
  if (profile?.call_budget !== profile?.call_sequence?.length) violations.push('call budget must equal call sequence length')
  if (profile?.source_snapshot_sha256 !== SOURCE_SNAPSHOT_SHA256) violations.push('source snapshot digest mismatch')
  if (profile?.template_sha256 !== TEMPLATE_SHA256) violations.push('template digest mismatch')
  if (profile?.matrix_registry_version !== 1) violations.push('matrix registry version must be 1')
  for (const field of ['prompt_bundle_sha256', 'matrix_registry_sha256', 'profile_sha256']) {
    if (!hexDigest(profile?.[field] ?? '')) violations.push(`${field} must be a lowercase SHA-256 digest`)
  }
  if (hexDigest(profile?.profile_sha256 ?? '') && profile.profile_sha256 !== profileSha256(profile)) violations.push('profile digest mismatch')
  return violations
}
