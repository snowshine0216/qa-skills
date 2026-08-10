import { canonicalJson } from './canonical-json.mjs'
import { sha256 } from './sha256.mjs'

export const OBSERVATION_PROMPT_ID = 'customer-defect-triage/observation-prompt/v1'
export const OBSERVATION_SANITIZER_VERSION = 'customer-defect-triage/observation-sanitizer/v1'
export const OBSERVATION_PROMPT_TEMPLATE = [
  'Return only a JSON document matching customer-defect-triage/observation-result/v1.',
  'Use only the provided sanitized evidence. Do not infer identities or reproduce raw text.',
].join('\n')

const INPUT_KEYS = Object.freeze(['issueKey', 'evidence'])
const EVIDENCE_KEYS = Object.freeze(['evidenceId', 'authorKind', 'sourceKind', 'createdAt', 'environment', 'excerpt'])
const FORBIDDEN_KEY = /(?:body|description|customer|jira|credential|password|token|authorization|header|cookie|query|reasoning|email|display|avatar|service\s*now|servicenow)/i
const FORBIDDEN_TEXT = /(?:authorization\s*:|bearer\s+\S+|cookie\s*:|(?:api[_-]?)?token\s*[=:]|password\s*[=:]|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:inc|sn)\d{5,}\b)/i

const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))

const validText = (value, length = 240) => typeof value === 'string' && value.length > 0 && value.length <= length
const validCreatedAt = (value) => value === null || (validText(value, 80) && !Number.isNaN(Date.parse(value)))

const sanitizedEvidence = (evidence) => exactKeys(evidence, EVIDENCE_KEYS) &&
  Object.keys(evidence).every((key) => !FORBIDDEN_KEY.test(key)) &&
  validText(evidence.evidenceId, 200) && ['human', 'automation', 'integration', 'unknown'].includes(evidence.authorKind) &&
  ['jira_comment', 'jira_description'].includes(evidence.sourceKind) && validCreatedAt(evidence.createdAt) &&
  validText(evidence.environment, 80) && validText(evidence.excerpt)

const forbiddenText = (input) => input.evidence.some((evidence) =>
  Object.values(evidence).some((value) => typeof value === 'string' && FORBIDDEN_TEXT.test(value)))

export const sanitizeObservationInput = (input) => {
  if (!exactKeys(input, INPUT_KEYS) || Object.keys(input).some((key) => FORBIDDEN_KEY.test(key))) {
    throw new Error('UNSANITIZED_OBSERVATION_INPUT')
  }
  if (!/^[A-Z][A-Z0-9]+-\d+$/.test(input.issueKey) || !Array.isArray(input.evidence) || !input.evidence.every(sanitizedEvidence)) throw new Error('UNSANITIZED_OBSERVATION_INPUT')
  if (forbiddenText(input)) throw new Error('UNSANITIZED_OBSERVATION_INPUT')
  return Object.freeze({ issueKey: input.issueKey, evidence: Object.freeze(input.evidence.map((entry) => Object.freeze({ ...entry }))) })
}

export const buildObservationPrompt = (input) => {
  const sanitizedInput = sanitizeObservationInput(input)
  const prompt = [OBSERVATION_PROMPT_TEMPLATE, canonicalJson(sanitizedInput)].join('\n')
  return Object.freeze({ id: OBSERVATION_PROMPT_ID, prompt, promptHash: sha256(prompt), sanitizedInput })
}
