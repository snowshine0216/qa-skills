const approval = (action) => ({
  status: action?.approval != null && action?.state !== 'proposed' ? 'approved' : 'not-approved',
  approvalId: action?.approval?.digest ?? null,
})

const replay = (verification) => ({
  status: verification?.status ?? 'unverified',
  checkId: verification?.identities?.checkId ?? null,
  faultyDigest: verification?.identities?.faulty?.digest ?? null,
  correctedDigest: verification?.identities?.corrected?.digest ?? null,
})

const laterExecution = (attempt) => ({
  status: attempt?.applicable === true && attempt?.attemptId ? 'executed' : 'not-executed',
  attemptId: attempt?.attemptId ?? null,
  checkId: attempt?.checkId ?? null,
  artifactId: attempt?.artifactId ?? null,
  result: attempt?.status ?? null,
})

const adoption = (value) => ({
  status: value?.status === 'computed' && (value.numerator?.count ?? 0) > 0 ? 'adopted' : 'not-adopted',
  count: value?.numerator?.count ?? 0,
})

export function tracePreventiveControl({ findingId, action, verification, laterAttempt, adoption: adoptionValue, effectiveness } = {}) {
  return {
    findingId: findingId ?? null,
    proposal: { proposalId: action?.proposalId ?? action?.actionId ?? null, version: action?.version ?? null, actionId: action?.actionId ?? null },
    approval: approval(action),
    replay: replay(verification),
    laterExecution: laterExecution(laterAttempt),
    adoption: adoption(adoptionValue),
    effectiveness: effectiveness ?? { label: 'inconclusive', reason: 'evaluation-prerequisites-missing' },
  }
}
