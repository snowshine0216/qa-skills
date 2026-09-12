const sameSet = (left, right) => Array.isArray(left)
  && left.length === right.length
  && [...left].sort().every((value, index) => value === [...right].sort()[index])
const HASH = /^[a-f0-9]{64}$/

const issue = (code, stage, expected, actual) => ({
  code,
  requirementId: null,
  evidenceId: stage?.id ?? null,
  expected,
  actual,
})

export const validateApproval = ({ approval, evidenceDigest, evidenceValid, stage }) => {
  const userMessage = approval?.schema === 'cdt-stage-approval/v1'
    && approval.source === 'user-message'
    && approval.reviewerKind === 'user'
    && /^user-message:.+/.test(approval.userMessageRef ?? '')
    && approval.decision === 'accepted'
  const expectedEvidence = [
    ...(stage?.automated ?? []).map(({ id }) => id),
    ...(stage?.visual ?? []).map(({ id }) => id),
  ]
  const issues = [
    ...(!evidenceValid || !HASH.test(evidenceDigest ?? '')
      ? [issue('APPROVAL_EVIDENCE_INVALID', stage, 'validated canonical closure-evidence digest', evidenceDigest)] : []),
    ...(!userMessage ? [issue('USER_APPROVAL_REQUIRED', stage, 'accepted actual user-message reference', approval)] : []),
    ...(approval?.scope !== 'stage-evidence-packet'
      ? [issue('APPROVAL_SCOPE_MISMATCH', stage, 'stage-evidence-packet', approval?.scope)] : []),
    ...(approval?.evidenceDigest !== evidenceDigest
      ? [issue('APPROVAL_EVIDENCE_DIGEST_MISMATCH', stage, evidenceDigest, approval?.evidenceDigest)] : []),
    ...(String(approval?.stageId) !== String(stage?.id)
      ? [issue('APPROVAL_STAGE_MISMATCH', stage, stage?.id, approval?.stageId)] : []),
    ...(!sameSet(approval?.evidenceIds, expectedEvidence)
      ? [issue('APPROVAL_EVIDENCE_MISMATCH', stage, expectedEvidence, approval?.evidenceIds)] : []),
  ]
  return { valid: issues.length === 0, issues }
}
