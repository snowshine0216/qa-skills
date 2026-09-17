const list = value => Array.isArray(value) ? value : []
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const issue = (code, evidenceId, expected, actual) => ({
  code, requirementId: 'R15', evidenceId, expected, actual,
})
const ref = value => value && ({ path: value.path, sha256: value.sha256 })
const limitationRefs = value => [ref(value?.decisionArtifact), ...list(value?.sourceAttempts).map(ref),
  ...(value?.requiredTestsProof ? [ref(value.requiredTestsProof.receipt), ref(value.requiredTestsProof.report)] : [])]
const recognized = (row, receipt) => {
  const value = receipt?.evidence?.acceptedLimitation
  return receipt?.schema === 'cdt-evidence-receipt/v2' && receipt.evidenceId === row?.evidenceId
    && receipt.evidence?.evidenceId === row?.evidenceId
    && value?.schema === 'cdt-stage-evidence-limitation/v1' && value.stageId === '7'
    && value.evidenceId === row?.evidenceId ? value : null
}

export const evidenceAcceptanceIssues = ({ row, receipt, artifacts, validateArtifact }) => {
  const refs = list(row?.acceptanceRefs); const limitation = recognized(row, receipt)
  if (!limitation) return []
  const expected = limitationRefs(limitation)
  const shape = same(refs, expected) && new Set(refs.map(item => item?.path)).size === refs.length
  return [...(shape ? [] : [issue('RERUN_ACCEPTANCE_REFS_MISMATCH', row.evidenceId, expected, refs)]),
    ...refs.flatMap(item => validateArtifact(item, artifacts, row.evidenceId))]
}

export const rerunAcceptanceIssues = args => {
  const issues = evidenceAcceptanceIssues(args)
  const refs = list(args.row?.acceptanceRefs); const limitation = recognized(args.row, args.receipt)
  return !limitation && refs.length > 0
    ? [issue('INVALID_RERUN_ACCEPTANCE_REFS', args.row?.evidenceId, [], refs)] : issues
}
