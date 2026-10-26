import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { publishAtomic, withStoreLockAsync } from '../../../../../lib/q4-workflow/evidence/atomic.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { assertManifest } from './source.mjs'
import { rebuildIndex } from './index.mjs'
export function reviewPaths(root) {
  return { registryPath: resolveAuthoritativeOutputPath(root, 'qa-progress/dashboard/intake.json'),
    dbPath: resolveAuthoritativeOutputPath(root, 'qa-progress/dashboard/review.sqlite') }
}
function appendedManifest(previous, sources) {
  assertManifest(previous)
  assertManifest({ schema: previous.schema, sources })
  for (const source of sources) {
    const prior = previous.sources.find(item => item.id === source.id)
    if (prior && canonicalJson(prior) !== canonicalJson(source)) throw new Error('SOURCE_ID_CONFLICT')
  }
  return { schema: previous.schema, sources: [...previous.sources, ...sources.filter(source => !previous.sources.some(prior => prior.id === source.id))]
    .sort((a, b) => a.id.localeCompare(b.id)) }
}
export async function appendIntake({ root, sources, dbPath = reviewPaths(root).dbPath, registryPath = reviewPaths(root).registryPath, fault }) {
  const lockRoot = assertNoLinks(`${registryPath}.writer`)
  mkdirSync(lockRoot, { recursive: true })
  return withStoreLockAsync(lockRoot, async () => {
    const previous = existsSync(assertNoLinks(registryPath)) ? JSON.parse(readFileSync(registryPath, 'utf8')) :
      { schema: 'qa-progress-dashboard-intake/v1', sources: [] }
    const manifest = appendedManifest(previous, sources)
    mkdirSync(assertNoLinks(dirname(registryPath)), { recursive: true })
    publishAtomic(registryPath, JSON.stringify(manifest, null, 2) + '\n')
    const result = await rebuildIndex({ root, dbPath, manifest, fault })
    return { ...result, status: result.rejected.length ? 'pending' : 'indexed', dbPath, registryPath }
  })
}
