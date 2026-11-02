import { acquireAttribution, projectAttribution, sealAttribution, attributionExtension } from './quality/attribution-acquire.mjs'
import { featureExtension } from './feature-execution/evidence.mjs'
import { candidateExtension } from './rca/evidence.mjs'
import { mkdirSync, renameSync, rmSync, openSync, closeSync, fsyncSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { canonicalJson } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { withStoreLockAsync } from '../../../../../lib/q4-workflow/evidence/atomic.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { assertManifest, readSource, sha256, verifiedBytes, verifyInput, reviewInstant } from './source.mjs'
import { assertSourceEnvelope, validatedInput, assertProjection } from './intake-contract.mjs'
import { projectSource } from './adapters.mjs'
import { assertReviewDatabaseTarget } from './database-paths.mjs'
import { prepareScriptSource } from './script-outcomes/prepare.mjs'
import { isLosslessTextIdentity } from './record-identity.mjs'
import { assertCapturedGithub } from './pr-measures/capability.mjs'
import { acquirePrs } from './pr-measures/acquire.mjs'
import { projectPrEvidence } from './pr-measures/normalize.mjs'
const stable = canonicalJson
const captureEvidence = (source, projection) => source.type === 'capture-receipt' ? {
  schema: projection.schema,
  knowledgeCutoff: projection.knowledgeCutoff,
  receipts: projection.receipts ?? [],
} : null
export async function admitSources(root, sources) {
  return admitWithProject(root, sources, projectSource)
}
// This entry acquires its own validated input. Caller-authored JSON cannot grant admission.
export async function admitCapturedPrSource({ root, captured, github, retained, seal }) {
  assertCapturedGithub(captured, github)
  const evidence = await acquirePrs(github, captured.descriptor, retained)
  const descriptor = seal(root, evidence)
  const admitted = await admitWithProject(root, [descriptor], data => {
    if (canonicalJson(data) !== canonicalJson(evidence)) throw new Error('PR_ACQUISITION_REQUIRED')
    return projectPrEvidence(data)
  })
  if (admitted.rejected.length) throw new Error(admitted.rejected[0].code)
  return { evidence, source: admitted.accepted[0] }
}
export async function admitCapturedAttributionSource({ root, captured, attribution, clock }) {
  const acquired = await acquireAttribution(captured, attribution, clock)
  const { evidence, descriptor } = sealAttribution(root, acquired)
  const admitted = await admitWithProject(root, [descriptor], data => {
    if (canonicalJson(data) !== canonicalJson(evidence)) throw new Error('ATTRIBUTION_ACQUISITION_REQUIRED')
    return projectAttribution(data)
  })
  if (admitted.rejected.length) throw new Error(admitted.rejected[0].code)
  return { source: admitted.accepted[0] }
}
async function admitWithProject(root, sources, project) {
  const accepted = [], rejected = []
  for (const source of [...sources].sort((a, b) => a.id.localeCompare(b.id))) {
    try {
      if (source.type === 'script-job-outcomes') { accepted.push(prepareScriptSource(root, source).source); continue }
      assertSourceEnvelope(source)
      if (typeof source.id !== 'string' || !source.id.trim() || !isLosslessTextIdentity(source.id)) {
        throw new Error('INVALID_SOURCE_ID')
      }
      const data = validatedInput(readSource(root, source))
      const projection = assertProjection(await project(data, source, root))
      for (const input of projection.inputs ?? []) verifyInput(root, input)
      for (const artifact of source.downloads ?? []) {
        if (!artifact.path?.endsWith('.zip')) throw new Error('UNSUPPORTED_DOWNLOAD')
        verifiedBytes(root, artifact)
      }
      assertItems(projection.items)
      accepted.push(projectedSource(source, projection))
    } catch (error) { rejected.push({ id: source.id, code: /^[A-Z_]+$/.test(error.message) ? error.message : 'MALFORMED_SOURCE' }) }
  }
  return { accepted, rejected }
}
export function projectedSource(source, projection) {
  const { attributionEvidence, rttEvidence, scriptEvidence, prEvidence, rcaEvidence, rcaStageEvidence, featureEvidence, ...descriptor } = source
  return { ...descriptor, ...(attributionExtension(projection) ? { attributionEvidence: attributionExtension(projection) } : {}), ...(featureExtension(projection) ? { id: featureExtension(projection).sourceId, featureEvidence: featureExtension(projection) } : {}), updatedAt: source.type === 'rtt-verification-evidence' || candidateExtension(projection) ? projection.observedAt : source.observedAt ?? projection.observedAt ?? null,
        publishedAt: projection.generatedAt ?? null, observedDate: projection.observedDate ?? null,
        coverage: projection.coverage ?? projection.sources ?? [], gaps: projection.gaps ?? [],
        streams: projection.streams ?? [], window: projection.window ?? null,
        inputs: projection.inputs ?? [], ...(candidateExtension(projection) ? { rcaEvidence: candidateExtension(projection) } : {}), ...(source.type === 'script-job-outcomes' ? { scriptEvidence: projection.scriptEvidence } : {}),
        ...(source.type === 'github-pr-evidence' ? { prEvidence: projection.prEvidence } : {}), ...(source.type === 'rtt-verification-evidence' ? { rttEvidence: projection.rttEvidence } : {}), ...(captureEvidence(source, projection) ?
          { capture: captureEvidence(source, projection) } : {}), items: projection.items }
}
export function assertItems(items) {
  if (!Array.isArray(items)) throw new Error('ITEMS_REQUIRED')
  for (const item of items) {
    if (!['id', 'stream', 'kind', 'key'].every(key => typeof item?.[key] === 'string' && item[key].trim())) throw new Error('INVALID_ITEM')
    if (!isLosslessTextIdentity(item.id)) throw new Error('INVALID_ITEM_ID')
    if (!['rtt', 'script-fix', 'rca', 'feature-testing'].includes(item.stream)) throw new Error('INVALID_ITEM')
    if (item.eventTime != null && !reviewInstant(item.eventTime)) throw new Error('INVALID_EVENT_TIME')
    if (item.observedAt != null && !reviewInstant(item.observedAt)) throw new Error('INVALID_OBSERVATION_TIME')
  }
  if (new Set(items.map(item => item.id)).size !== items.length) throw new Error('DUPLICATE_ITEM_ID')
}
function populate(db, result, digest) {
  db.exec('CREATE TABLE sources(id TEXT PRIMARY KEY, json TEXT); CREATE TABLE items(id TEXT PRIMARY KEY, stream TEXT, eventTime TEXT, json TEXT); CREATE INDEX item_stream ON items(stream); CREATE TABLE meta(json TEXT); BEGIN;')
  const insertSource = db.prepare('INSERT INTO sources VALUES (?, ?)')
  const insertItem = db.prepare('INSERT INTO items VALUES (?, ?, ?, ?)')
  for (const source of result.accepted) {
    const { items, ...provenance } = source
    insertSource.run(source.id, stable(provenance))
    for (const item of items) {
      const row = { ...item, intakeSourceId: source.id, sourceId: item.sourceId ?? source.id, sourceSha256: source.sha256 }
      insertItem.run(canonicalJson([source.id, item.id]), row.stream, row.eventTime ?? null, stable(row))
    }
  }
  db.prepare('INSERT INTO meta VALUES (?)').run(stable({ digest, rejected: result.rejected }))
  db.exec('COMMIT;')
}
export async function rebuildIndex({ root, manifest, dbPath, fault = () => {} }) {
  assertManifest(manifest)
  assertReviewDatabaseTarget(dbPath)
  const result = await admitSources(root, manifest.sources)
  const digest = sha256(stable(result))
  mkdirSync(assertNoLinks(dirname(dbPath)), { recursive: true })
  assertNoLinks(dbPath)
  const temporary = `${dbPath}.${randomUUID()}.tmp`
  const lockRoot = assertNoLinks(`${dbPath}.writer`)
  mkdirSync(lockRoot, { recursive: true })
  return withStoreLockAsync(lockRoot, async () => {
    try {
    const { DatabaseSync } = loadNodeSqlite()
    const db = new DatabaseSync(temporary)
    try { populate(db, result, digest) } finally { db.close() }
    const file = openSync(temporary, 'r')
    try { fsyncSync(file) } finally { closeSync(file) }
    fault('before-publish')
    renameSync(temporary, dbPath)
    return { digest, accepted: result.accepted.length, items: result.accepted.reduce((sum, source) => sum + source.items.length, 0), rejected: result.rejected }
    } finally { rmSync(temporary, { force: true }) }
  })
}
