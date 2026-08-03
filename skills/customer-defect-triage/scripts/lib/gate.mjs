const COMMIT_PATTERN = /^[0-9a-f]{40}$/i

const allChecks = (document) => [
  ...(Array.isArray(document?.automatedChecks) ? document.automatedChecks : []),
  ...(Array.isArray(document?.eyeballChecks) ? document.eyeballChecks : []),
]

const expectedStatus = (evidenceId) =>
  evidenceId.startsWith('E') ? 'approved' : 'pass'

const assertRequiredEvidence = (document, evidenceId) => {
  const check = allChecks(document).find(({ id }) => id === evidenceId)
  if (!check) throw new Error(`Stage ${document.stage} required evidence ${evidenceId} is missing`)
  if (check.status !== expectedStatus(evidenceId)) {
    throw new Error(`Stage ${document.stage} required evidence ${evidenceId} is not passing`)
  }
}

export function validateGateResult(document, expectedStage, requiredEvidenceIds) {
  if (!document) throw new Error(`Stage ${expectedStage} gate result is missing`)
  if (document.stage !== expectedStage) {
    throw new Error(`Gate result expected stage ${expectedStage} but received ${document.stage}`)
  }
  if (document.decision !== 'green') {
    throw new Error(`Stage ${expectedStage} gate decision must be green`)
  }
  if (!COMMIT_PATTERN.test(document.commit ?? '')) {
    throw new Error(`Stage ${expectedStage} gate must name a 40-character commit`)
  }
  if (typeof document.approvedBy !== 'string' || !document.approvedBy.trim()) {
    throw new Error(`Stage ${expectedStage} gate requires human approval`)
  }
  for (const evidenceId of requiredEvidenceIds) {
    assertRequiredEvidence(document, evidenceId)
  }
  return document
}
