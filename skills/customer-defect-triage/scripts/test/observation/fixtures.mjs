export const validObservationDocument = () => ({
  schemaVersion: 'customer-defect-triage/observation-result/v1', runId: 'run-1', modelCallId: 'call-1',
  issueFingerprint: 'f'.repeat(64), issueKey: 'BCDA-10700', lifecycleGeneration: 1,
  sanitizedInputHash: 'a'.repeat(64), promptHash: 'b'.repeat(64), outputSchemaHash: 'c'.repeat(64), versionBundleId: 'd'.repeat(64), manifestHash: 'e'.repeat(64),
  resultPath: '/tmp/validated-result.json', requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
  observedProvider: 'codex', observedModel: 'gpt-5.6-terra', terminalDisposition: 'completed',
  observations: [{ evidenceId: 'comment-1', authorKind: 'human', sourceKind: 'jira_comment', createdAt: '2026-08-10T00:00:00.000Z',
    environment: 'customer', outcome: 'confirmed', confidence: 0.9, excerpt: 'Sanitized excerpt.' }], unresolvedQuestions: [],
})
