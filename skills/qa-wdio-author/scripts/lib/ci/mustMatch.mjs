// PURE: ci_job stored-config checklist. Tester / TestURL / Password are not compared.
import { CONFIG_FILE, SCRIPT_PATH, STORED_BRANCH, isEmptyTcList } from './ciConstants.mjs'

const param = (job, name) => job?.parameters?.[name]

export function evaluateMustMatch(job) {
  if (!job || typeof job !== 'object') {
    return { ok: false, issues: ['job JSON missing'] }
  }
  const issues = []
  if (job.leaf !== true) {
    issues.push('job is not a leaf WorkflowJob (copy a leaf LibraryWeb_* job, not a MultiJob)')
  }
  if (job.scriptPath !== SCRIPT_PATH) {
    issues.push(`scriptPath must be ${SCRIPT_PATH} (got ${job.scriptPath ?? 'missing'})`)
  }
  const configFile = param(job, 'ConfigFile')
  if (configFile !== CONFIG_FILE) {
    issues.push(`stored ConfigFile must be ${CONFIG_FILE} (got ${configFile ?? 'missing'})`)
  }
  const branch = param(job, 'Branch')
  if (branch !== STORED_BRANCH) {
    issues.push(`stored Branch must be ${STORED_BRANCH} (got ${branch ?? 'missing'})`)
  }
  if (!isEmptyTcList(param(job, 'tcList'))) {
    issues.push('stored tcList must be empty or absent')
  }
  return { ok: issues.length === 0, issues }
}
