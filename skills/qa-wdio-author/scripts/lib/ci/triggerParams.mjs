// PURE: proving-run trigger params. ExtraArgs is a Jenkinsfile Binding
// field (empty string is enough). Do not pass ConfigFile or tcList.
export function buildTriggerParams({ branch, tester, testUrl } = {}) {
  return {
    Branch: branch,
    Tester: tester,
    TestURL: testUrl,
    Password: '',
    ExtraArgs: '',
  }
}
