import { targetSummary } from './targetHistory.mjs'
import { embeddedArtifact as readEmbeddedArtifact } from './embeddedArtifact.mjs'
import { mapConcurrent } from '../execution/concurrency.mjs'

const contains = async (github, repo, ancestor, descendant) => Boolean(ancestor && descendant && await github.commitContains(repo, ancestor, descendant))

async function matchesForTarget({ source, target, deps, concurrency }) {
  const rows = await deps.jenkins.listBuildRows(target.job, undefined, undefined, target.docker_repository, target.ci)
  const kind = target.containment.kind
  if (kind === 'artifact-manifest-chain') {
    return rows.flatMap((row) => {
      const evidence = source.containingWarEvidence?.find((item) => item.war_version === row.version)
      return evidence ? [{ ...row, evidence }] : []
    })
  }
  if (kind === 'source-ancestry') {
    const items = await mapConcurrent(rows, concurrency, async (row) => (await contains(deps.github, target.repository, source.commit, row.checkoutSha))
      ? { ...row, evidence: { kind, repository: target.repository, ancestor: source.commit, descendant: row.checkoutSha, contains: true } } : null)
    return items.filter(Boolean)
  }
  const items = await mapConcurrent(rows, concurrency, async (row) => {
    const artifact = deps.artifacts?.embeddedArtifact
      ? await deps.artifacts.embeddedArtifact({ row, target })
      : await readEmbeddedArtifact({ row, target, github: deps.github })
    if (!artifact) return null
    if (kind === 'embedded-artifact-reference') {
      const upstream = source.containingWarEvidence?.find((item) => item.war_version === artifact.version) ?? { war_version: artifact.version }
      return source.containingWarVersions?.includes(artifact.version) ? { ...row, embedded_artifact: artifact, evidence: { kind, artifact, verified_upstream_war: upstream } } : null
    }
    return (await contains(deps.github, source.repository, source.commit, artifact.commit_hash))
      ? { ...row, embedded_artifact: artifact, evidence: { kind, artifact, repository: source.repository, ancestor: source.commit, descendant: artifact.commit_hash, contains: true } } : null
  })
  return items.filter(Boolean)
}

export async function resolveContainment({ source, targets, deps, concurrency = 4 }) {
  const resolved = await mapConcurrent(targets, concurrency, async (target) => {
    const matches = await matchesForTarget({ source, target, deps, concurrency })
    return { ...target, matches, ...targetSummary(matches) }
  })
  return { targets: resolved, seen: true, since: source.since ?? null }
}
