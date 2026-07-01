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

// Effect: same correlation, then read the image build's docker tag
export function findImageBuild(job, commitSha, windowN = WINDOW_DEFAULT, run = defaultJenkinsRunner) {
  const buildsJson = JSON.parse(run(['status', '--job', job,
    '--tree', `builds[number,result,changeSet[items[commitId]]]{0,${windowN}}`]))
  const matched = correlateBuild(buildsJson, commitSha)
  if (!matched) return null
  const detail = run(['status', '--job', job, '--build', String(matched.number), '/api/json'])
  return { ...matched, dockerTag: parseDockerTag(detail) }
}
