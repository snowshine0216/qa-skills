import { createVersionBundle } from '../lib/version-bundle.mjs'
import { canonicalJson } from '../lib/canonical-json.mjs'
import { deriveIssueFingerprint } from '../lib/source-revision.mjs'
import { sha256 } from '../lib/sha256.mjs'

export const CONTEXTUAL_LABEL_REJECTS = Object.freeze([
  'body raw payload', 'description raw payload', 'displayName Jane Doe', 'reasoning hidden rationale',
  'avatar https://example.invalid/avatar', 'password hunter2', 'token abc123', 'API_KEY abc123', 'session-id abc123',
  'password hunter', 'password was hunter2', 'token abcdef', 'API_KEY secretvalue', 'session-id opaquevalue',
  '- body raw payload', 'summary\n  - token abc123', '  body ordinary words', '\tbody ordinary words',
  '+ token ordinary', '# description ordinary words',
  '## ### >> - [ ] 1. • body confidential copied text', '- [ ] description inferred text',
  '>> avatar user-image', '— customer identity alice', '### reasoning internal rationale',
  'body confidential copied text', 'description inferred text', 'avatar user-image', 'displayName alice', 'customer identity alice',
  '## token opaque', '- [ ] password secretvalue', 'The password was hunter2.', 'The token is abcdef.',
  'The API key was opaquevalue.', 'The session ID is opaquevalue.',
])

export const CONTEXTUAL_LABEL_ALLOWS = Object.freeze([
  'The response body was empty.', 'Reproduced in the customer environment.', 'The Jira-comment text was reviewed.',
  'Body was empty.', 'Description was not provided.', 'Avatar failed to load.', 'Password reset succeeded.',
  'Token refresh succeeded.', 'API key rotation was completed.',
  'Body empty.', 'Description not provided.', 'The password was redacted.', 'The session ID is unavailable.',
  '1. password reset succeeded', '> API_KEY rotation completed', '• avatar failed to load', '◦ token refresh succeeded',
])

const SANITIZED_INPUT = Object.freeze({
  issueKey: 'BCDA-10700', evidence: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment',
    createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer', excerpt: 'Reproduced in the customer environment.' }],
})
const SOURCE_REVISION = '2026-08-10T00:00:00.000Z'
const SANITIZED_INPUT_HASH = sha256(canonicalJson(SANITIZED_INPUT))

export const OBSERVATION_INPUT = Object.freeze({
  runId: 'run-1', modelCallId: 'call-1', issueFingerprint: deriveIssueFingerprint({ issueKey: 'BCDA-10700', sourceRevision: SOURCE_REVISION, sanitizedInputHash: SANITIZED_INPUT_HASH }), issueKey: 'BCDA-10700',
  sourceRevision: SOURCE_REVISION,
  lifecycleGeneration: 1, sanitizedInputRef: 'inputs/BCDA-10700.json', resultPath: '/tmp/validated-result.json',
  codeRevision: '4abf84845e48ad9fac30790e70fa52033685e490', requestedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
  sanitizedInput: SANITIZED_INPUT,
})

export const createObservationBundle = (input = OBSERVATION_INPUT) => createVersionBundle({
  codeRevision: input.codeRevision, reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
  requestedProvider: input.requestedProvider, requestedModel: input.requestedModel, requestedReasoning: input.requestedReasoning,
})
