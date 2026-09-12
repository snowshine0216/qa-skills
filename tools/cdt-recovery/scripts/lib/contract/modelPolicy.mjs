const EXPECTED = Object.freeze({ role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high' })
const same = (left, right) => EXPECTED.role === left?.role
  && EXPECTED.model === left?.model
  && EXPECTED.reasoningEffort === left?.reasoningEffort

const issue = (code, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: 'model-policy', expected, actual,
})

const identityIssues = (name, identity) => same(identity)
  ? []
  : [issue(`${name.toUpperCase()}_MODEL_MISMATCH`, EXPECTED, identity)]

const retryIssues = retry => {
  if (!retry) return []
  return same(retry.from) && same(retry.to)
    ? []
    : [issue('MODEL_FALLBACK_FORBIDDEN', { from: EXPECTED, to: EXPECTED }, retry)]
}

export const validateModelPolicy = ({ requested, configured, loaded, resolved, fallback, retry }) => {
  const issues = [
    ...identityIssues('requested', requested),
    ...identityIssues('configured', configured),
    ...identityIssues('loaded', loaded),
    ...(resolved === null || resolved === undefined ? [] : identityIssues('resolved', resolved)),
    ...(fallback === 'forbidden-without-user-change'
      ? [] : [issue('MODEL_FALLBACK_FORBIDDEN', 'forbidden-without-user-change', fallback)]),
    ...retryIssues(retry),
  ]
  const valid = issues.length === 0
  const status = !valid
    ? 'model policy rejected'
    : resolved === null || resolved === undefined
      ? 'configuration verified; runtime resolution unobservable'
      : 'runtime resolution verified'
  return { valid, status, issues }
}
