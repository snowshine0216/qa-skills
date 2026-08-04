import { buildReviewBundle } from './reviewBundles.mjs'

const proposalType = preview => {
  const type = String(JSON.parse(preview.content).article?.type ?? 'domain').replaceAll('_', '-')
  return ['domain', 'operational', 'cross-functional'].includes(type) ? type : 'domain'
}
const componentFrom = (artifact, preview, name) => ({
  name, artifact_id: artifact.artifact_id, digest: preview.digest, content: preview.content,
  required: true, source_snapshot: artifact.source_snapshot, page_id: artifact.page_id, status: artifact.status,
})
const proposalBundle = async (artifactReader, artifact) => {
  const preview = await artifactReader.readForReview(artifact.artifact_id)
  const bundleType = artifact.kind === 'xmind-waiver' ? 'xmind-waiver' : proposalType(preview)
  const name = bundleType === 'xmind-waiver' ? 'waiver.json' : 'proposal.json'
  return buildReviewBundle({
    bundle_id: `${bundleType}:${artifact.artifact_id}`, bundle_type: bundleType,
    components: [componentFrom(artifact, preview, name)],
  })
}
const goldenBundles = async (artifactReader, artifacts, glossaryDigest, staleCandidates) => {
  const caseIds = [...new Set(artifacts.filter(item => item.kind === 'golden-component').map(item => item.case_id))].sort()
  return Promise.all(caseIds.map(async caseId => {
    const records = artifacts.filter(item => item.kind === 'golden-component' && item.case_id === caseId)
    const components = await Promise.all(records.map(async artifact => componentFrom(
      artifact, await artifactReader.readForReview(artifact.artifact_id), artifact.component,
    )))
    return buildReviewBundle({
      bundle_id: `golden:${caseId}`, bundle_type: 'golden', components,
      current_glossary_digest: staleCandidates.has(`golden:${caseId}`) ? glossaryDigest : null,
    })
  }))
}

export function createReviewBundleReader({ artifactReader, glossaryStore }) {
  const list = async () => {
    const [artifacts, glossary, stale] = await Promise.all([artifactReader.list(), glossaryStore.read(), glossaryStore.staleCandidates()])
    const proposalArtifacts = artifacts.filter(item => ['staging-proposal', 'xmind-waiver'].includes(item.kind))
    const bundles = await Promise.all(proposalArtifacts.map(item => proposalBundle(artifactReader, item)))
    return [...bundles, ...(await goldenBundles(artifactReader, artifacts, glossary.digest, new Set(stale)))]
      .sort((left, right) => left.bundle_id.localeCompare(right.bundle_id))
  }
  const get = async bundleId => {
    const bundle = (await list()).find(item => item.bundle_id === bundleId)
    if (!bundle) throw new Error(`Unknown review bundle "${bundleId}"`)
    return bundle
  }
  return { list, get }
}
