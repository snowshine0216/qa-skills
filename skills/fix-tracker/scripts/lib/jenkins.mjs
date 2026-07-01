// skills/fix-tracker/scripts/lib/jenkins.mjs
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseApplicationVersion, parseDockerTag } from './discovery.mjs'

export const WINDOW_DEFAULT = 60

const JENKINS_CLI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'jenkins', 'scripts', 'jenkins.mjs')

// Effect boundary: wrap the shared jenkins.mjs, scoped to the mstr_internal instance
export function defaultJenkinsRunner(args) {
  return execFileSync(process.execPath, [JENKINS_CLI, '--ci', 'mstr_internal', ...args],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
}

// Pure: first (lowest-number) build whose changeSet contains the commit
export function correlateBuild(buildsJson, commitSha) {
  const builds = [...(buildsJson.builds ?? [])].sort((a, b) => a.number - b.number)
  const hit = builds.find((b) =>
    (b.changeSet?.items ?? []).some((it) => it.commitId?.startsWith(commitSha) || commitSha.startsWith(it.commitId)))
  return hit ? { number: hit.number, result: hit.result ?? null } : null
}

// Pure: first (lowest-number) build whose APPLICATION_VERSION equals `version`. The image
// job's changeSet tracks artifacts_info, not web-dossier source, so it can't be found by
// the web-dossier commit — but war and image builds of the same web-dossier version share
// APPLICATION_VERSION, so the image is located by matching the war's version (the same
// version-equality-match used across the fix chain, never parsed/ordered).
export function correlateBuildByVersion(buildsJson, version) {
  // Guard the null-match footgun: a build with no APPLICATION_VERSION also parses to
  // value === null, so correlating on a null/empty version would falsely match a
  // versionless build. Callers must supply a real version to correlate.
  if (!version) return null
  // Newest-first: if a version was retried (same APPLICATION_VERSION built more than
  // once), the latest attempt is the current terminal truth — an older FAILURE must not
  // shadow a newer SUCCESS (nor vice-versa). This differs from correlateBuild's
  // lowest-number "first build to carry the commit" semantics: that keys on when a commit
  // landed, this keys on the definitive current result for a version.
  const builds = [...(buildsJson.builds ?? [])].sort((a, b) => b.number - a.number)
  const hit = builds.find((b) => parseApplicationVersion(JSON.stringify(b)).value === version)
  return hit ? { number: hit.number, result: hit.result ?? null } : null
}

// Effect: fetch recent builds with changeSet, correlate, then read the war build's injected env
export function findWarBuild(job, commitSha, windowN = WINDOW_DEFAULT, run = defaultJenkinsRunner) {
  const buildsJson = JSON.parse(run(['status', '--job', job,
    '--tree', `builds[number,result,changeSet[items[commitId]]]{0,${windowN}}`]))
  const matched = correlateBuild(buildsJson, commitSha)
  if (!matched) return null
  const env = run(['status', '--job', job, '--build', String(matched.number), '--injectedEnvVars'])
  // B7: parseApplicationVersion returns { value, source } provenance. warVersion
  // keeps the plain value for equality use; warVersionSource surfaces a non-'params'
  // source (envMap/build_tag) so a misconfigured job is visible on the card.
  const { value, source } = parseApplicationVersion(env)
  return { ...matched, warVersion: value, warVersionSource: source }
}

// Effect: locate the image build by APPLICATION_VERSION match (see correlateBuildByVersion
// for why version, not commit), then read its docker tag. Pull each build's parameters so
// the version is available for matching.
export function findImageBuildByVersion(job, version, windowN = WINDOW_DEFAULT, run = defaultJenkinsRunner) {
  const buildsJson = JSON.parse(run(['status', '--job', job,
    '--tree', `builds[number,result,actions[parameters[name,value]]]{0,${windowN}}`]))
  const matched = correlateBuildByVersion(buildsJson, version)
  if (!matched) return null
  const detail = run(['status', '--job', job, '--build', String(matched.number)])
  return { ...matched, dockerTag: parseDockerTag(detail) }
}
