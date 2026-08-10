import { canonicalJson } from './canonical-json.mjs'
import { sha256 } from './sha256.mjs'
import { OBSERVATION_PROMPT_ID, OBSERVATION_PROMPT_TEMPLATE, OBSERVATION_SANITIZER_VERSION } from './observation-prompt.mjs'
import { OBSERVATION_RESULT_SCHEMA_HASH, OBSERVATION_RESULT_SCHEMA_ID } from './observation-schema.mjs'

export const MAX_PROMPT_TOKENS = 12000
export const MAX_RESPONSE_TOKENS = 2000
export const VERSION_BUNDLE_SCHEMA_ID = 'customer-defect-triage/observation-version-bundle/v1'

const commit = (value) => /^[a-f0-9]{40}$/.test(value ?? '')
const text = (value) => typeof value === 'string' && value.length > 0
const immutable = (value) => Array.isArray(value) ? Object.freeze(value.map(immutable)) :
  Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, item && typeof item === 'object' ? immutable(item) : item])))

export const createVersionBundle = (input) => {
  const required = ['reducerVersion', 'contractVersion', 'requestedProvider', 'requestedModel', 'requestedReasoning']
  if (!commit(input?.codeRevision) || !required.every((key) => text(input[key]))) throw new Error('INVALID_VERSION_BUNDLE')
  const content = {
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
  }
  const contentHash = sha256(canonicalJson(content))
  return immutable({ ...content, contentHash, versionBundleId: contentHash })
}
