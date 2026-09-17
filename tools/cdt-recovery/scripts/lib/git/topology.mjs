const ALWAYS_PROTECTED = new Set(['main', 'master'])
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const issue = (code, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: 'git-topology', expected, actual,
})

export const validateTopology = ({ expected, actual }) => {
  if (!isObject(expected)) return { valid: false, issues: [issue('INVALID_TOPOLOGY_EXPECTED', 'topology object', expected)] }
  if (!isObject(actual)) return { valid: false, issues: [issue('INVALID_TOPOLOGY_ACTUAL', 'repository state object', actual)] }
  const prMalformed = actual.pr !== null && actual.pr !== undefined && !isObject(actual.pr)
  const pr = isObject(actual.pr) ? actual.pr : null
  const configured = new Set(Array.isArray(expected.protectedBranches) ? expected.protectedBranches : [])
  const protectedBase = branch => ALWAYS_PROTECTED.has(branch)
    || branch === expected?.defaultBranch
    || /^m\d{4}$/i.test(branch ?? '')
    || configured.has(branch)
  const issues = [
    ...(prMalformed ? [issue('INVALID_PR_STATE', 'PR object or null', actual.pr)] : []),
    ...(actual?.headBranch !== expected.stageBranch
      ? [issue('STAGE_BRANCH_MISMATCH', expected.stageBranch, actual?.headBranch)] : []),
    ...(actual?.headSha !== expected.acceptedHeadSha
      ? [issue('ACCEPTED_HEAD_STALE', expected.acceptedHeadSha, actual?.headSha)] : []),
    ...(protectedBase(expected.integration) || (pr && protectedBase(pr.base))
      ? [issue('PROTECTED_STAGE_BASE', expected.integration, pr?.base ?? null)] : []),
    ...(pr && pr.base !== expected.integration
      ? [issue('WRONG_INTEGRATION_TARGET', expected.integration, pr.base)] : []),
    ...(pr && pr.base !== expected.acceptedBase
      ? [issue('ACCEPTED_TOPOLOGY_STALE', expected.acceptedBase, pr.base)] : []),
    ...(pr && pr.head !== expected.stageBranch
      ? [issue('STAGE_BRANCH_MISMATCH', expected.stageBranch, pr.head)] : []),
    ...(pr && pr.headSha !== expected.acceptedHeadSha
      ? [issue('ACCEPTED_HEAD_STALE', expected.acceptedHeadSha, pr.headSha)] : []),
    ...(pr && expected.expectedPrNumber !== null && expected.expectedPrNumber !== undefined
      && pr.number !== expected.expectedPrNumber
      ? [issue('ACCEPTED_PR_NUMBER_STALE', expected.expectedPrNumber, pr.number)] : []),
    ...(pr && expected.acceptedPrState && pr.state !== expected.acceptedPrState
      ? [issue('ACCEPTED_PR_STATE_STALE', expected.acceptedPrState, pr.state)] : []),
    ...(pr?.state === 'MERGED' && (pr.number !== expected.expectedPrNumber || pr.head !== expected.stageBranch)
      ? [issue('UNRELATED_MERGED_PR', { number: expected.expectedPrNumber, head: expected.stageBranch }, pr)] : []),
    ...(!pr && expected.expectedPrNumber !== null && expected.expectedPrNumber !== undefined
      ? [issue('EXPECTED_PR_MISSING', expected.expectedPrNumber, null)] : []),
  ]
  return { valid: issues.length === 0, issues }
}
