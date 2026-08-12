import { canonicalJson } from './canonical-json.mjs'
import { OBSERVATION_AUTHOR_KINDS, OBSERVATION_SANITIZER_VERSION, OBSERVATION_SOURCE_KINDS, containsForbiddenObservationText, deepFreeze, hasExactKeys, isValidCreatedAt } from './observation/schema.mjs'
import { sha256 } from './sha256.mjs'

export const OBSERVATION_PROMPT_ID = 'customer-defect-triage/observation-prompt/v1'
export { OBSERVATION_SANITIZER_VERSION }
export const OBSERVATION_PROMPT_TEMPLATE = [
  'Return only a JSON document matching customer-defect-triage/observation-result/v1.',
  'Use only the provided sanitized evidence. Do not infer identities or reproduce raw text.',
].join('\n')

const INPUT_KEYS = Object.freeze(['issueKey', 'evidence'])
const EVIDENCE_KEYS = Object.freeze(['evidenceId', 'authorKind', 'sourceKind', 'createdAt', 'environment', 'excerpt'])

const validText = (value, length = 240) => typeof value === 'string' && value.length > 0 && value.length <= length

const sanitizedEvidence = (evidence) => hasExactKeys(evidence, EVIDENCE_KEYS) &&
  validText(evidence.evidenceId, 200) && OBSERVATION_AUTHOR_KINDS.includes(evidence.authorKind) &&
  OBSERVATION_SOURCE_KINDS.includes(evidence.sourceKind) && isValidCreatedAt(evidence.createdAt) &&
  validText(evidence.environment, 80) && validText(evidence.excerpt)

export const sanitizeObservationInput = (input) => {
  if (!hasExactKeys(input, INPUT_KEYS)) throw new Error('UNSANITIZED_OBSERVATION_INPUT')
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(input.issueKey) || !Array.isArray(input.evidence) || !input.evidence.every(sanitizedEvidence)) throw new Error('UNSANITIZED_OBSERVATION_INPUT')
  if (containsForbiddenObservationText(input) || new Set(input.evidence.map(({ evidenceId }) => evidenceId)).size !== input.evidence.length) throw new Error('UNSANITIZED_OBSERVATION_INPUT')
  return deepFreeze({ issueKey: input.issueKey, evidence: input.evidence })
}

export const buildObservationPrompt = (input) => {
  const sanitizedInput = sanitizeObservationInput(input)
  const prompt = [OBSERVATION_PROMPT_TEMPLATE, canonicalJson(sanitizedInput)].join('\n')
  return Object.freeze({ id: OBSERVATION_PROMPT_ID, prompt, promptHash: sha256(prompt), sanitizedInput })
}

export const validateObservationPrompt = ({ id, prompt, promptHash } = {}) => {
  if (![id, prompt, promptHash].every((value) => typeof value === 'string' && value.length > 0)) throw new Error('INVALID_OBSERVATION_PROMPT')
  const prefix = `${OBSERVATION_PROMPT_TEMPLATE}\n`
  if (!prompt.startsWith(prefix)) throw new Error('INVALID_OBSERVATION_PROMPT')
  try {
    const rebuilt = buildObservationPrompt(JSON.parse(prompt.slice(prefix.length)))
    if (id !== rebuilt.id || prompt !== rebuilt.prompt || promptHash !== rebuilt.promptHash) throw new Error('mismatch')
    return rebuilt
  } catch { throw new Error('INVALID_OBSERVATION_PROMPT') }
}
