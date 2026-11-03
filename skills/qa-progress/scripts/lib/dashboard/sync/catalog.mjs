import { captureAttribution } from '../quality/attribution-capability.mjs'
import { captureFeature } from '../feature-execution/capability.mjs'
import { captureRca } from '../rca/capability.mjs'
import { captureGithub } from '../pr-measures/capability.mjs'
import { captureRtt } from '../rtt/capability.mjs'
import { readFileSync, existsSync } from 'node:fs'
import { assertNoLinks, assertSafeContent } from '../../../../../../lib/q4-workflow/evidence/safety.mjs'
import { reviewPaths } from '../registry.mjs'
import { assertManifest, sourcePath } from '../source.mjs'
import { assertSourceEnvelope } from '../intake-contract.mjs'
import { digest, identity, sourceKey, syncError } from './contract.mjs'

export function readCatalog(root) {
  let manifest
  try {
    manifest = assertManifest(JSON.parse(readFileSync(assertNoLinks(reviewPaths(root).registryPath), 'utf8')))
    for (const source of manifest.sources) {
      assertSourceEnvelope(source)
      identity(source.id, 'SOURCE_ID')
      sourcePath(root, source.path)
      if (!/^[a-f0-9]{64}$/.test(source.sha256)) throw syncError('HASH_REQUIRED')
    }
  } catch { throw syncError('LOCAL_CATALOG_UNAVAILABLE') }
  return manifest.sources
}

export function registeredSources(root, rtt, github, rca, feature, attribution) {
  let local
  try { local = readCatalog(root) }
  catch (error) { if ((!rtt && !github && !rca && !feature && !attribution) || existsSync(reviewPaths(root).registryPath)) throw error; local = [] }
  return [...local, ...(captureAttribution(attribution) ? [captureAttribution(attribution).descriptor] : []), ...(captureFeature(feature) ? [captureFeature(feature).descriptor] : []), ...(captureRca(rca) ? [captureRca(rca).descriptor] : []), ...(captureRtt(rtt) ? [captureRtt(rtt).descriptor] : []), ...(captureGithub(github) ? [captureGithub(github).descriptor] : [])]
}

export function captureSources(root, sourceIds, rtt, github, rca, feature, attribution) {
  const catalog = registeredSources(root, rtt, github, rca, feature, attribution)
  if (!catalog.length) throw syncError('NO_LOCAL_EVIDENCE')
  const selected = sourceIds ? sourceIds.map(id => {
    const source = catalog.find(entry => entry.id === id)
    if (!source) throw syncError('SOURCE_NOT_REGISTERED')
    return source
  }) : catalog
  return selected.sort((a, b) => a.id.localeCompare(b.id)).map(descriptor => {
    if (descriptor.type === 'jira-attribution-capability') return captureAttribution(attribution)
    if (descriptor.type === 'local-feature-capability') return captureFeature(feature)
    if (descriptor.type === 'jira-rca-capability') return captureRca(rca)
    if (descriptor.type === 'github-pr-capability') return captureGithub(github)
    if (descriptor.type === 'jira-rtt-capability') return captureRtt(rtt)
    assertSafeContent(descriptor)
    const snapshot = JSON.parse(JSON.stringify(descriptor))
    return { sourceKey: sourceKey(snapshot.id), adapter: 'retained-local/v1',
      fingerprint: digest(snapshot), descriptor: snapshot }
  })
}
