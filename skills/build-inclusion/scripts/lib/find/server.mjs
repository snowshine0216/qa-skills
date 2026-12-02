import { compared, unknown } from '../evidence.mjs'
import { isCommitSha } from '../refs.mjs'

const SERVER_REPO = 'mstr-kiai/server'
const CONTAINER_REPO = 'mstr-kiai/container-iserver'
const MANIFEST = 'artifacts_info.json'

const jobs = (branch) => ({
  server: `server-.-${branch}-.-stage-1-release-linux`,
  image: `container-iserver-.-${branch}-.-stage-1-docker`,
})

function failed(error) {
  return { method: 'sha', verdict: 'unknown', evidence: {}, error: String(error.message ?? error) }
}

function requiredBuild(build, kind) {
  if (!build?.commit) return `${kind} has no source commit`
  if (!isCommitSha(build.commit)) return `${kind} source "${build.commit}" is not a commit SHA`
  if (!build.version) return `${kind} has no APPLICATION_VERSION`
  return null
}

function serverBuildStage(merge, branch, github, jenkins) {
  const job = jobs(branch).server
  const build = jenkins.latestBuild(job)
  const reason = requiredBuild(build, 'latest successful server build')
  if (reason) return unknown('sha', reason)
  const evidence = { job, url: build.url, buildNumber: build.number, buildVersion: build.version }
  return compared({ github, repoFull: SERVER_REPO, mergeSha: merge.mergeSha, head: build.commit, evidence })
}

function serverArtifact(text) {
  let manifest
  try { manifest = JSON.parse(text) } catch { return { reason: `${CONTAINER_REPO}/${MANIFEST} is not valid JSON` } }
  const entry = manifest?.dependencies?.Server
  const nexus = entry?.nexus_info
  if (entry?.git_repo !== SERVER_REPO || nexus?.artifact_id !== 'BIN_linux_release') {
    return { reason: `${CONTAINER_REPO}/${MANIFEST} has no authoritative Server BIN_linux_release dependency` }
  }
  if (!nexus.version || !nexus.commit_hash) return { reason: 'Server BIN_linux_release lacks version or commit_hash' }
  if (!isCommitSha(nexus.commit_hash)) return { reason: `Server BIN_linux_release commit_hash "${nexus.commit_hash}" is not a commit SHA` }
  return { version: nexus.version, commit: nexus.commit_hash }
}

function imageStage(merge, branch, github, jenkins) {
  const job = jobs(branch).image
  const build = jenkins.latestBuild(job, 'iserver')
  const reason = requiredBuild(build, 'latest successful iserver image')
  if (reason) return unknown('sha', reason)
  if (!build.imageTag) return unknown('sha', 'latest successful iserver image has no successful iserver METRICS_DOCKER tag')
  const artifact = serverArtifact(github.fileAtRef(CONTAINER_REPO, MANIFEST, build.commit))
  if (artifact.reason) return unknown('sha', artifact.reason)
  const evidence = {
    job, url: build.url, buildNumber: build.number, imageBuildVersion: build.version,
    imageTag: build.imageTag, containerSourceCommit: build.commit, embeddedServerVersion: artifact.version,
  }
  return compared({ github, repoFull: SERVER_REPO, mergeSha: merge.mergeSha, head: artifact.commit, evidence })
}

const safe = async (read) => {
  try { return await read() } catch (error) { return failed(error) }
}

export async function evaluateServerStages({ merge, branch, github, jenkins }) {
  const [serverBuild, iserverImage] = await Promise.all([
    safe(() => serverBuildStage(merge, branch, github, jenkins)),
    safe(() => imageStage(merge, branch, github, jenkins)),
  ])
  return { serverBuild, iserverImage }
}
