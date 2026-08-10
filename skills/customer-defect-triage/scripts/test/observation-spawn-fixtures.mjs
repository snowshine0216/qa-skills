import { createVersionBundle } from '../lib/version-bundle.mjs'

export const OBSERVATION_INPUT = Object.freeze({
  runId: 'run-1', modelCallId: 'call-1', issueFingerprint: 'f'.repeat(64), issueKey: 'BCDA-10700',
  lifecycleGeneration: 1, sanitizedInputRef: 'inputs/BCDA-10700.json', resultPath: '/tmp/validated-result.json',
  codeRevision: '4abf84845e48ad9fac30790e70fa52033685e490', requestedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
  sanitizedInput: {
    issueKey: 'BCDA-10700', evidence: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment',
      createdAt: '2026-08-10T00:00:00.000Z', environment: 'customer', excerpt: 'Reproduced in the customer environment.' }],
  },
})

export const createObservationBundle = (input = OBSERVATION_INPUT) => createVersionBundle({
  codeRevision: input.codeRevision, reducerVersion: 'triage-reducer/v1', contractVersion: 'observation-contract/v1',
  requestedProvider: input.requestedProvider, requestedModel: input.requestedModel, requestedReasoning: input.requestedReasoning,
})
