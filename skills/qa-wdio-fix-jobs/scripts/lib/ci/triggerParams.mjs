// ExtraArgs is a Jenkinsfile Binding field. An omitted key drops the empty
// default from buildWithParameters; send "" when the stored value is empty.
export function buildTriggerParams({
  branch,
  tcList,
  extraArgs,
  configFile,
  webServerUsername,
} = {}) {
  return {
    Branch: branch,
    tcList,
    ExtraArgs: extraArgs == null ? '' : extraArgs,
    ConfigFile: configFile,
    webServerUsername,
  }
}

// approved-draft (ADR 0055): the CI rerun of an unattended fix is the failed job itself on the fix branch.
// jobParameters = the job's stored defaults (`jenkins.mjs job` → parameters). Branch and tcList are
// required; ExtraArgs, ConfigFile and webServerUsername keep their stored values and are sent only when the
// job has them. Returns { params } or { reason }.
export function rerunParams(jobParameters, { branch, caseIds }) {
  const stored = jobParameters ?? {}
  for (const name of ['Branch', 'tcList']) {
    if (!Object.hasOwn(stored, name)) return { reason: `the job has no ${name} parameter` }
  }
  const all = buildTriggerParams({ branch, tcList: caseIds.join(','), extraArgs: stored.ExtraArgs,
    configFile: stored.ConfigFile, webServerUsername: stored.webServerUsername })
  const kept = Object.entries(all).filter(([name]) => name === 'Branch' || name === 'tcList' || Object.hasOwn(stored, name))
  return { params: Object.fromEntries(kept) }
}
