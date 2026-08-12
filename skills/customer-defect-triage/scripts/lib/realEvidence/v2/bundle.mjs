import { canonicalJson } from '../../canonical-json.mjs'
import { sha256 } from '../../sha256.mjs'

export const V2_REQUEST_LIMITS = Object.freeze({ maxPromptTokens: 1200, maxResponseTokens: 400 })
export const V2_PROMPT_CONTRACT = Object.freeze({
  id: 'customer-defect-triage/sanitized-observation-prompt/v1',
  input: Object.freeze({ issueKey: 'BCDA-10700', evidence: Object.freeze(['evidenceId', 'authorKind', 'sourceKind', 'createdAt', 'environment']) }),
  evidenceIdPattern: '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$',
})
export const V2_RESULT_CONTRACT = Object.freeze({
  id: 'customer-defect-triage/real-e2-completed-result/v1',
  fields: Object.freeze(['terminalDisposition', 'observations', 'unresolvedQuestions']),
  terminalDisposition: 'completed', outcomes: Object.freeze(['confirmed', 'rejected', 'inconclusive']),
  unresolvedQuestions: Object.freeze([]),
})

const oid = (value) => /^[a-f0-9]{40}$/.test(value ?? '')
const content = (codeRevision) => ({ schemaVersion: 'customer-defect-triage/real-e2-version-bundle/v1', codeRevision,
  promptContract: V2_PROMPT_CONTRACT, resultContract: V2_RESULT_CONTRACT, limits: V2_REQUEST_LIMITS,
  provider: 'codex', model: 'gpt-5.6-terra', reasoning: 'medium' })

export const createV2VersionBundle = ({ codeRevision }) => {
  if (!oid(codeRevision)) throw new Error('REAL_E2_VERSION_BUNDLE_INVALID')
  const value = content(codeRevision), digest = sha256(canonicalJson(value))
  return Object.freeze({ ...value, sha256: digest, id: digest })
}

const bodyFreeId = (value) => typeof value === 'string' && new RegExp(V2_PROMPT_CONTRACT.evidenceIdPattern).test(value)
export const validV2Prompt = (value) => value && typeof value === 'object' && Object.keys(value).length === 2 &&
  value.issueKey === V2_PROMPT_CONTRACT.input.issueKey && Array.isArray(value.evidence) && value.evidence.length > 0 &&
  value.evidence.every((entry) => entry && typeof entry === 'object' && Object.keys(entry).length === 5 &&
    V2_PROMPT_CONTRACT.input.evidence.every((key) => Object.hasOwn(entry, key)) && bodyFreeId(entry.evidenceId) &&
    ['human', 'automation', 'integration', 'unknown'].includes(entry.authorKind) && entry.sourceKind === 'jira_comment' &&
    typeof entry.createdAt === 'string' && Number.isFinite(Date.parse(entry.createdAt)) && entry.environment === 'customer')
