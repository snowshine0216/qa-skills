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
