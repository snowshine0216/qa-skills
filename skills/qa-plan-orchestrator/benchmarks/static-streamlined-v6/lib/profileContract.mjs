import { createHash } from 'node:crypto'
import { buildGenerationPromptTemplates } from './prompts.mjs'

export const SOURCE_SNAPSHOT_SHA256 = '494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0'
export const TEMPLATE_SHA256 = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'
export const CALL_SEQUENCES = Object.freeze({
  'static-s4': Object.freeze(['coverage_spine', 'coverage_package', 'unified_audit', 'final_refactor']),
  'static-s5': Object.freeze(['coverage_spine', 'coverage_ledger', 'canonical_draft', 'unified_audit', 'final_refactor']),
  'static-s6': Object.freeze(['coverage_spine', 'coverage_ledger', 'canonical_draft', 'coverage_xf_audit', 'checkpoint_quality_audit', 'final_refactor']),
})
export const PROFILE_IDENTITIES = Object.freeze({
  'static-s4': Object.freeze({ profile_revision: 3, prompt_bundle_sha256: '87d6e4ce387e5db72bf19669e1bc91f7fa32d5b2ed37c2f8d80a40f874e23d4e', matrix_registry_sha256: 'caf21a30f2be4bef6743d82a8ca7f21dbfd84f25fda5cf2fadb20f9120c0615d' }),
  'static-s5': Object.freeze({ profile_revision: 3, prompt_bundle_sha256: '8aca390bd2e561dbe8243787ec4b389f8ba6a750a1162fa0c9ef8044cc54d26d', matrix_registry_sha256: 'caf21a30f2be4bef6743d82a8ca7f21dbfd84f25fda5cf2fadb20f9120c0615d' }),
  'static-s6': Object.freeze({ profile_revision: 3, prompt_bundle_sha256: '383c30ccb2c2a1559baef5ef63031b86ba63aaad0f979bc0794042a78e3c0e93', matrix_registry_sha256: 'caf21a30f2be4bef6743d82a8ca7f21dbfd84f25fda5cf2fadb20f9120c0615d' }),
})

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const stableJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}
const positiveInteger = (value) => Number.isInteger(value) && value > 0
const hexDigest = (value) => /^[a-f0-9]{64}$/.test(value)
const profileFields = Object.freeze(['profile_schema_version', 'profile_id', 'profile_revision', 'cohort_generation', 'call_sequence', 'call_budget', 'source_snapshot_sha256', 'template_sha256', 'prompt_bundle_sha256', 'matrix_registry_version', 'matrix_registry_sha256', 'profile_sha256'])

export function canonicalPromptBundle(callSequence, promptTemplates) {
  return Buffer.concat(callSequence.flatMap((call) => {
    const template = promptTemplates[call]
    if (typeof template !== 'string') throw new Error(`missing prompt template: ${call}`)
    return [Buffer.from(`${call.length}:${call}\n`), Buffer.from(`${Buffer.byteLength(template)}:${template}\n`)]
  }))
}

export function profileSha256(profile) {
  const { profile_sha256, ...identity } = profile
  return sha256(stableJson(identity))
}

export function buildProfile({
  profileId, profileRevision, cohortGeneration, prompts, promptTemplates, matrixRegistryBytes,
}) {
  const callSequence = CALL_SEQUENCES[profileId]
  if (!callSequence) throw new Error(`unknown profile: ${profileId}`)
  const templates = promptTemplates ?? buildGenerationPromptTemplates(callSequence, prompts)
  const profile = {
    profile_schema_version: 1, profile_id: profileId, profile_revision: profileRevision, cohort_generation: cohortGeneration,
    call_sequence: Object.freeze([...callSequence]), call_budget: callSequence.length,
    source_snapshot_sha256: SOURCE_SNAPSHOT_SHA256, template_sha256: TEMPLATE_SHA256,
    prompt_bundle_sha256: sha256(canonicalPromptBundle(callSequence, templates)), matrix_registry_version: 1,
    matrix_registry_sha256: sha256(matrixRegistryBytes),
  }
  return Object.freeze({ ...profile, profile_sha256: profileSha256(profile) })
}

export function validateProfilePromptBundle(profile, promptTemplates) {
  try {
    const digest = sha256(canonicalPromptBundle(profile?.call_sequence ?? [], promptTemplates ?? {}))
    return digest === profile?.prompt_bundle_sha256 ? [] : ['runtime prompt template bundle digest mismatch']
  } catch (error) {
    return [`runtime prompt template bundle is invalid: ${error.message}`]
  }
}

export function validateProfile(profile) {
  const violations = []
  const expectedCalls = CALL_SEQUENCES[profile?.profile_id]
  const identity = PROFILE_IDENTITIES[profile?.profile_id]
  if (Object.keys(profile ?? {}).some((field) => !profileFields.includes(field))) violations.push('profile contains unexpected fields')
  if (profile?.profile_schema_version !== 1) violations.push('profile schema version must be 1')
  if (!expectedCalls) violations.push('profile id is not a supported static profile')
  if (!positiveInteger(profile?.profile_revision)) violations.push('profile revision must be a positive integer')
  if (!positiveInteger(profile?.cohort_generation)) violations.push('cohort generation must be a positive integer')
  if (expectedCalls && stableJson(profile.call_sequence) !== stableJson(expectedCalls)) violations.push(`call sequence does not match ${profile.profile_id}`)
  if (profile?.call_budget !== profile?.call_sequence?.length) violations.push('call budget must equal call sequence length')
  if (profile?.source_snapshot_sha256 !== SOURCE_SNAPSHOT_SHA256) violations.push('source snapshot digest mismatch')
  if (profile?.template_sha256 !== TEMPLATE_SHA256) violations.push('template digest mismatch')
  if (profile?.matrix_registry_version !== 1) violations.push('matrix registry version must be 1')
  for (const field of ['prompt_bundle_sha256', 'matrix_registry_sha256', 'profile_sha256']) if (!hexDigest(profile?.[field] ?? '')) violations.push(`${field} must be a lowercase SHA-256 digest`)
  if (identity && profile?.profile_revision !== identity.profile_revision) violations.push(`profile revision does not match ${profile.profile_id} revision identity`)
  if (identity && profile?.prompt_bundle_sha256 !== identity.prompt_bundle_sha256) violations.push(`prompt bundle digest does not match ${profile.profile_id} revision identity`)
  if (identity && profile?.matrix_registry_sha256 !== identity.matrix_registry_sha256) violations.push(`matrix registry digest does not match ${profile.profile_id} revision identity`)
  if (hexDigest(profile?.profile_sha256 ?? '') && profile.profile_sha256 !== profileSha256(profile)) violations.push('profile digest mismatch')
  return violations
}
