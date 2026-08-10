import { canonicalJson } from './canonical-json.mjs'
import { sha256 } from './sha256.mjs'
import { OBSERVATION_PROMPT_ID, OBSERVATION_PROMPT_TEMPLATE, OBSERVATION_SANITIZER_VERSION } from './observation-prompt.mjs'
import { OBSERVATION_RESULT_SCHEMA_HASH, OBSERVATION_RESULT_SCHEMA_ID, deepFreeze, hasExactKeys } from './observation-schema.mjs'

export const MAX_PROMPT_TOKENS = 12000
export const MAX_RESPONSE_TOKENS = 2000
export const VERSION_BUNDLE_SCHEMA_ID = 'customer-defect-triage/observation-version-bundle/v1'

const commit = (value) => /^[a-f0-9]{40}$/.test(value ?? '')
const text = (value) => typeof value === 'string' && value.length > 0
const BUNDLE_CONTENT_KEYS = Object.freeze([
  'schemaVersion', 'codeRevision', 'promptTemplate', 'outputSchema', 'sanitizerVersion', 'reducerVersion',
  'contractVersion', 'requestedProvider', 'requestedModel', 'requestedReasoning', 'maxPromptTokens', 'maxResponseTokens',
])
const BUNDLE_KEYS = Object.freeze([...BUNDLE_CONTENT_KEYS, 'contentHash', 'versionBundleId'])

const bundleContent = (input) => ({
  schemaVersion: VERSION_BUNDLE_SCHEMA_ID,
  codeRevision: input.codeRevision,
  promptTemplate: { id: OBSERVATION_PROMPT_ID, sha256: sha256(OBSERVATION_PROMPT_TEMPLATE) },
  outputSchema: { id: OBSERVATION_RESULT_SCHEMA_ID, sha256: OBSERVATION_RESULT_SCHEMA_HASH },
  sanitizerVersion: OBSERVATION_SANITIZER_VERSION,
  reducerVersion: input.reducerVersion,
  contractVersion: input.contractVersion,
  requestedProvider: input.requestedProvider,
  requestedModel: input.requestedModel,
  requestedReasoning: input.requestedReasoning,
  maxPromptTokens: MAX_PROMPT_TOKENS,
  maxResponseTokens: MAX_RESPONSE_TOKENS,
})

export const createVersionBundle = (input) => {
  const required = ['reducerVersion', 'contractVersion', 'requestedProvider', 'requestedModel', 'requestedReasoning']
  if (!commit(input?.codeRevision) || !required.every((key) => text(input[key]))) throw new Error('INVALID_VERSION_BUNDLE')
  const content = bundleContent(input)
  const contentHash = sha256(canonicalJson(content))
  return deepFreeze({ ...content, contentHash, versionBundleId: contentHash })
}

export const validateVersionBundle = (bundle) => {
  if (!hasExactKeys(bundle, BUNDLE_KEYS) || !commit(bundle.codeRevision) ||
    !['reducerVersion', 'contractVersion', 'requestedProvider', 'requestedModel', 'requestedReasoning'].every((key) => text(bundle[key]))) {
    throw new Error('INVALID_VERSION_BUNDLE')
  }
  const expected = bundleContent(bundle)
  const actual = Object.fromEntries(BUNDLE_CONTENT_KEYS.map((key) => [key, bundle[key]]))
  const contentHash = sha256(canonicalJson(expected))
  if (canonicalJson(expected) !== canonicalJson(actual) ||
    bundle.contentHash !== contentHash || bundle.versionBundleId !== contentHash) throw new Error('INVALID_VERSION_BUNDLE')
  return deepFreeze(bundle)
}
