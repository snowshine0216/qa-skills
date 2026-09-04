import { parsePackageVersion, parseAutoBumpCommitMessage, versionMatch } from '../discovery.mjs'
import { branchFor } from '../topology.mjs'
import { mapConcurrent } from '../execution/concurrency.mjs'
import { containingWarAnalysis } from './artifactManifest.mjs'

const fullRepo = (root) => `${root.owner}/${root.repo}`

function rootHop(repo, rootPr, view) {
  return { repo, kind: 'human', merged: view.merged, merged_at: view.mergedAt, downstream_change: { type: 'pr', ref: rootPr.number, merged: view.merged, merged_at: view.mergedAt } }
}

async function packageSource({ route, rootPr, rootView, releaseLine, github }) {
  const rootRepo = fullRepo(rootPr)
  if (!rootView.merged) return { source: null, hops: [rootHop(rootRepo, rootPr, rootView)] }
  const published = parsePackageVersion(await github.fileAtRef(rootRepo, route.propagation.source_manifest, rootView.mergeCommit))
  const downstream = route.propagation.downstream_repository
  const manifest = route.propagation.downstream_manifest
  const commits = await github.commitsForPath(downstream, manifest, branchFor({}, downstream, releaseLine))
  const module = route.propagation.package.split('/').at(-1)
  const bump = commits.find((commit) => {
    const parsed = parseAutoBumpCommitMessage(commit.message, module)
    return parsed && versionMatch(parsed.to, published)
  })
  const hops = [rootHop(rootRepo, rootPr, rootView), { repo: downstream, kind: 'automated', merged: Boolean(bump), merged_at: bump?.date ?? null, downstream_change: bump ? { type: 'commit', ref: bump.sha, merged: true, merged_at: bump.date } : null }]
  return { source: bump ? { repository: downstream, commit: bump.sha, since: bump.date } : null, hops }
}

async function mojoSource({ route, rootPr, rootView, github, jenkins, manifests }) {
  const rootRepo = fullRepo(rootPr)
  const hops = [rootHop(rootRepo, rootPr, rootView)]
  if (!rootView.merged) return { source: null, hops }
  const mojoRows = await jenkins.listBuildRows(route.propagation.mojo_build.job, undefined, undefined, undefined, route.propagation.mojo_build.ci)
  const sourceBuilds = (await mapConcurrent(mojoRows, 4, async (row) => (
    row.checkoutSha && await github.commitContains(rootRepo, rootView.mergeCommit, row.checkoutSha) ? row : null
  ))).filter(Boolean)
  const warTarget = route.terminal.targets.find((target) => target.containment.kind === 'artifact-manifest-chain')
  const warRows = await jenkins.listBuildRows(warTarget.job, undefined, undefined, undefined, warTarget.ci)
  const warAnalysis = await containingWarAnalysis({
    warVersions: warRows.map((row) => row.version).filter(Boolean), rootCommit: rootView.mergeCommit,
    rootRepository: rootRepo, manifests: { ...manifests, artifacts: route.propagation.manifests }, github,
  })
  const { evidence: containingWarEvidence, diagnostics: containingWarDiagnostics } = warAnalysis
  return { source: {
    repository: rootRepo, commit: rootView.mergeCommit, since: rootView.mergedAt,
    containingWarVersions: containingWarEvidence.map((item) => item.war_version),
    containingWarEvidence, containingWarDiagnostics, intermediate_builds: sourceBuilds,
  }, hops }
}

export async function resolvePropagation({ rootPr, route, releaseLine, rootView: suppliedRootView, deps }) {
  const github = deps.github
  const rootRepo = fullRepo(rootPr)
  const rootView = suppliedRootView ?? await github.prView(rootRepo, rootPr.number)
  if (route.propagation.kind === 'direct-source') return {
    source: rootView.merged ? { repository: rootRepo, commit: rootView.mergeCommit, since: rootView.mergedAt } : null,
    hops: [rootHop(rootRepo, rootPr, rootView)],
  }
  if (route.propagation.kind === 'package-manifest') return packageSource({ route, rootPr, rootView, releaseLine, github })
  if (route.propagation.kind === 'artifact-manifest-chain') return mojoSource({ route, rootPr, rootView, github, jenkins: deps.jenkins, manifests: deps.manifests })
  throw new Error(`Unsupported propagation kind: ${route.propagation.kind}`)
}
