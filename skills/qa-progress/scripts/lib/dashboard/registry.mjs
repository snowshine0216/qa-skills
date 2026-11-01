import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { resolveAuthoritativeOutputPath } from '../../../../../lib/output.mjs'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { publishAtomic, withStoreLockAsync } from '../../../../../lib/q4-workflow/evidence/atomic.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { assertManifest } from './source.mjs'
import { rebuildIndex, admitSources } from './index.mjs'
import { admitApplicationRecords, applicationPaths } from './record-store.mjs'
import { assertSeparateDatabasePaths } from './database-paths.mjs'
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
function withRegistryWriter(registryPath, operation) {
  const lockRoot = assertNoLinks(`${registryPath}.writer`)
  mkdirSync(lockRoot, { recursive: true })
  return withStoreLockAsync(lockRoot, operation)
}
function appendCatalog(registryPath, sources) {
  const previous = existsSync(assertNoLinks(registryPath)) ? JSON.parse(readFileSync(registryPath, 'utf8')) :
    { schema: 'qa-progress-dashboard-intake/v1', sources: [] }
  const manifest = appendedManifest(previous, sources)
  mkdirSync(assertNoLinks(dirname(registryPath)), { recursive: true })
  publishAtomic(registryPath, JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}
export async function registerSources({ root, sources, registryPath = reviewPaths(root).registryPath }) {
  return withRegistryWriter(registryPath, async () => {
    assertManifest({ schema: 'qa-progress-dashboard-intake/v1', sources })
    const validation = await admitSources(root, sources)
    if (validation.rejected.length) return { status: 'rejected', registered: 0, rejected: validation.rejected }
    const manifest = appendCatalog(registryPath, sources)
    return { status: 'registered', registered: manifest.sources.length, rejected: [], registryPath,
      diagnostics: validation.accepted.flatMap(source => source.scriptEvidence?.rejectedMembers ?? []) }
  })
}
// Read the complete set under the same authority intake holds through publication.
// rebuildIndex stays registry-lock-free so intake never reacquires its own lock.
export async function rebuildDashboard({ root, dbPath = reviewPaths(root).dbPath,
  registryPath = reviewPaths(root).registryPath, manifestPath = registryPath }) {
  return withRegistryWriter(registryPath, async () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    return rebuildIndex({ root, dbPath, manifest })
  })
}
export async function appendIntake({ root, sources, dbPath = reviewPaths(root).dbPath,
  appDbPath = applicationPaths(root).dbPath, registryPath = reviewPaths(root).registryPath, fault }) {
  assertSeparateDatabasePaths(dbPath, appDbPath)
  return withRegistryWriter(registryPath, async () => {
    const manifest = appendCatalog(registryPath, sources)
    const result = await rebuildIndex({ root, dbPath, manifest, fault })
    const application = await admitApplicationRecords({ root, dbPath: appDbPath, sources: manifest.sources })
    return { ...result, status: result.rejected.length ? 'pending' : 'indexed', dbPath, appDbPath, registryPath,
      application }
  })
}
