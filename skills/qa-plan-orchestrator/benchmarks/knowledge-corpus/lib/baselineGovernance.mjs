const sameSet = (left, right) => (
  [...left].sort().join('\n') === [...right].sort().join('\n')
)

export function authorizeBaselineUpdate(adjudication, caseIds) {
  if (adjudication?.decision !== 'approve_baseline') throw new Error('adjudication_not_approved')
  if (!adjudication.reviewer) throw new Error('missing_reviewer')
  if (!/^sha256:[a-f0-9]{64}$/.test(adjudication.approval_digest || '')) throw new Error('missing_approval_digest')
  if (adjudication.accept_all_supported !== false) throw new Error('accept_all_forbidden')
  if (!sameSet(adjudication.case_ids || [], caseIds || [])) throw new Error('case_set_mismatch')
  return { authorized: true, adjudication_id: adjudication.adjudication_id }
}
