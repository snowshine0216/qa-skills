import { labelDeployment } from '../delivery/deployment.mjs'

const firstPresent = (...values) => values.find((value) => value != null && value !== '') ?? null

const hopCommitSha = (hop) => firstPresent(
  hop?.commitSha,
  hop?.sha,
  hop?.downstream_change?.ref,
  hop?.downstream_change?.sha,
)

const commitShaFromHops = (hops) => {
  const list = Array.isArray(hops) ? hops : []
  const merged = list.filter((hop) => hop?.merged)
  const pool = merged.length > 0 ? merged : list
  for (let index = pool.length - 1; index >= 0; index -= 1) {
    const sha = hopCommitSha(pool[index])
    if (sha) return sha
  }
  return null
}

const asBuild = (war) => {
  if (!war || typeof war !== 'object') return null
  return {
    version: war.warVersion ?? war.version ?? null,
    digest: war.digest ?? null,
    result: war.result ?? null,
  }
}

const asArtifact = (image) => {
  if (!image || typeof image !== 'object') return null
  return {
    tag: image.dockerTag ?? image.tag ?? null,
    digest: image.digest ?? null,
    result: image.result ?? null,
  }
}

export function readContainment(fixRecord) {
  const terminal = fixRecord?.terminal ?? {}
  const build = asBuild(terminal.war)
  const artifact = asArtifact(terminal.image)
  const commitSha = commitShaFromHops(fixRecord?.hops)
  if (build == null && artifact == null && commitSha == null) return null
  return {
    build,
    artifact,
    commitSha,
    introduction: { status: 'unknown', reason: 'containment-is-not-introduction' },
    affectedArtifact: { status: 'unknown', reason: 'fixing-artifact-is-not-affected-artifact' },
  }
}

export function interpretContainment(fixRecord) {
  return labelDeployment({
    containment: readContainment(fixRecord),
    deploymentRecord: fixRecord?.deploymentRecord ?? null,
  })
}
