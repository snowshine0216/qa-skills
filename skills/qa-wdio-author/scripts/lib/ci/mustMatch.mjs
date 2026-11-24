// PURE: ci_job stored-config checklist. TestURL / Password are not compared.
// Stored Tester is checked separately (storedTester.mjs) against the automation
// user when the authored spec depends on the run credentials.
import { isEmptyTcList } from './ciConstants.mjs'

const param = (job, name) => job?.parameters?.[name]
const present = (value) => value != null && String(value).trim() !== ''

export function evaluateMustMatch(job, identity = {}) {
  if (!job || typeof job !== 'object') {
    return { ok: false, issues: ['job JSON missing'] }
  }
  const issues = []
  if (job.leaf !== true) {
    issues.push('job is not a leaf WorkflowJob (copy a leaf LibraryWeb_* job, not a MultiJob)')
  }
  if (!present(identity.scriptPath) || job.scriptPath !== identity.scriptPath) {
    issues.push(`scriptPath must be ${identity.scriptPath} (got ${job.scriptPath ?? 'missing'})`)
  }
  const configFile = param(job, 'ConfigFile')
  if (!present(identity.configFile) || configFile !== identity.configFile) {
    issues.push(`stored ConfigFile must be ${identity.configFile} (got ${configFile ?? 'missing'})`)
  }
  const branch = param(job, 'Branch')
  if (!present(identity.storedBranch) || branch !== identity.storedBranch) {
    issues.push(`stored Branch must be ${identity.storedBranch} (got ${branch ?? 'missing'})`)
  }
  if (!isEmptyTcList(param(job, 'tcList'))) {
    issues.push('stored tcList must be empty or absent')
  }
  return { ok: issues.length === 0, issues }
}
