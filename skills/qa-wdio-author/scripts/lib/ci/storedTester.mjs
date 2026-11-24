// PURE: ci_job stored-Tester rule. Jenkins logs in as the job's stored Tester,
// and a tracked shared Jenkinsfile (Declarative parameters {}) resets that
// default every run. The ci_run proving POST passes Tester explicitly, so only
// this check sees what a normal (manual or scheduled) build runs as.
const trimmed = (value) => String(value ?? '').trim()

function describeSpecs(credentialSpecs) {
  return credentialSpecs.map(({ path, reason }) => `${path} (${reason})`).join(', ')
}

function testerProblem(tester, automationUser) {
  if (!automationUser) return 'task automation_user is missing, so the stored Tester cannot be confirmed'
  if (!tester) {
    return `job has no stored Tester, so Jenkins logs in as the Jenkinsfile default instead of '${automationUser}'`
  }
  if (tester === automationUser) return null
  return `stored Tester '${tester}' is not the automation user '${automationUser}'`
}

function remedy(automationUser) {
  const user = automationUser || '<automation_user>'
  return 'Fix one of: pin the suite users in a committed constants module under tests/wdio/constants/ '
    + 'and make the spec credentials helper read it instead of browsers.params.credentials; '
    + `or pick or configure a job whose stored Tester is ${user}.`
}

export function evaluateStoredTester({ job, automationUser, credentialSpecs = [] } = {}) {
  const user = trimmed(automationUser)
  const problem = testerProblem(trimmed(job?.parameters?.Tester), user)
  if (!problem || credentialSpecs.length === 0) return { ok: true, issues: [] }
  const issue = `${problem}, and ${describeSpecs(credentialSpecs)} depends on the run credentials. `
    + 'The shared Jenkinsfile resets the job Tester default every run, so every normal build logs in as that user. '
    + remedy(user)
  return { ok: false, issues: [issue] }
}
