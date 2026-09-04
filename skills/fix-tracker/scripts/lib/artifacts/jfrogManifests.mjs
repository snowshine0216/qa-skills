import { mergeConfig, loadDotenv, requireConfig } from '../../../../../lib/env.mjs'

const defaultBase = 'https://jfrog.internal.microstrategy.com/artifactory'

function manifestPath(repository, branch, artifact, version) {
  return `${repository}/com/microstrategy/${branch}/${artifact}/${version}/${artifact}-${version}.json`
}

export function createJfrogManifests({ fetchFn = fetch, config = mergeConfig(process.env, loadDotenv()), baseUrl = defaultBase, repository = 'mstr-maven-manifests-virtual', artifacts = {} } = {}) {
  const token = requireConfig(config, 'JFROG_TOKEN')
  const names = {
    webDossier: artifacts.web_dossier_artifact ?? 'web-dossier',
    biweb: artifacts.biweb_artifact ?? 'BIWeb',
    mojojs: artifacts.mojojs_artifact ?? 'MojoJS',
  }
  const getJson = async (branch, artifact, version) => {
    const response = await fetchFn(`${baseUrl}/${manifestPath(repository, branch, artifact, version)}`, { headers: { Authorization: `Bearer ${token}` } })
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`JFrog manifest unavailable: ${artifact} ${version} (${response.status})`)
    return response.json()
  }
  return {
    webDossier: (version, branch = 'm2021', artifact = names.webDossier) => getJson(branch, artifact, version),
    biweb: (version, branch = 'm2021', artifact = names.biweb) => getJson(branch, artifact, version),
    async mojoCommit(version, branch = 'm2021', artifact = names.mojojs) {
      const response = await fetchFn(`${baseUrl}/${repository}/com/microstrategy/${branch}/${artifact}/${version}/${artifact}-${version}.zip.commithash`, { headers: { Authorization: `Bearer ${token}` } })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`JFrog ${artifact} commit sidecar unavailable: ${version} (${response.status})`)
      return (await response.text()).trim() || null
    },
  }
}
