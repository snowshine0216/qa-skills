import { readFileSync } from 'node:fs'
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

export function captureSources(root, sourceIds) {
  const catalog = readCatalog(root)
  if (!catalog.length) throw syncError('NO_LOCAL_EVIDENCE')
  const selected = sourceIds ? sourceIds.map(id => {
    const source = catalog.find(entry => entry.id === id)
    if (!source) throw syncError('SOURCE_NOT_REGISTERED')
    return source
  }) : catalog
  return selected.sort((a, b) => a.id.localeCompare(b.id)).map(descriptor => {
    assertSafeContent(descriptor)
    const snapshot = JSON.parse(JSON.stringify(descriptor))
    return { sourceKey: sourceKey(snapshot.id), adapter: 'retained-local/v1',
      fingerprint: digest(snapshot), descriptor: snapshot }
  })
}
