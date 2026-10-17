import { compileSpineExecutionProjection } from './spineExecutionProjection.mjs'
import { legacyExclusionFailures } from './spineProjectionAuthority.mjs'
import { createHash } from 'node:crypto'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { validateSourceObligations } from './sourceObligations.mjs'
import { resolvedSpineClarificationObligations } from './spineClarificationCoverage.mjs'

const SCHEMA = 'qpo-spine-coverage-receipt/v1'
const REQUIRED_ROLES = ['source_manifest', 'obligations', 'bindings', 'spine', 'decision_snapshot', 'source_review', 'spine_review']
const OPTIONAL_ROLES = ['raw_decisions', 'clarification_coverage', 'source_resolution_review']
const ALLOWED_ROLES = new Set([...REQUIRED_ROLES, ...OPTIONAL_ROLES])
const DIGEST_FIELDS = {
  source_manifest: 'source_manifest_sha256', obligations: 'obligations_sha256', bindings: 'bindings_sha256',
  spine: 'spine_sha256', decision_snapshot: 'decisions_sha256', source_review: 'source_review_sha256', spine_review: 'spine_review_sha256',
  raw_decisions: 'raw_decisions_sha256', clarification_coverage: 'clarification_coverage_sha256',
  source_resolution_review: 'source_resolution_review_sha256',
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const canonicalJsonBytes = (value) => `${JSON.stringify(value, null, 2)}\n`

export function buildSpineCoverageReceipt({ featureId, artifacts, status = 'accepted', unresolvedObligationIds = [] }) {
  const dependencies = Object.entries(artifacts).map(([role, artifact]) => ({ role, path: artifact.path, sha256: sha256(artifact.bytes) }))
  const digests = Object.fromEntries(dependencies.flatMap((row) => DIGEST_FIELDS[row.role] ? [[DIGEST_FIELDS[row.role], row.sha256]] : []))
  return { schema: SCHEMA, feature_id: featureId, packet_root: '.', ...digests, status, unresolved_obligation_ids: [...unresolvedObligationIds], dependencies }
}

function safePath(root, path) {
  if (isAbsolute(path)) return null
  const resolved = resolve(root, path)
  const rel = relative(resolve(root), resolved)
  return rel.startsWith('..') || isAbsolute(rel) ? null : resolved
}

async function readRegularDependency({ packetRoot, row, failures }) {
  const path = safePath(packetRoot, row.path)
  if (!path) { failures.push(`unsafe dependency path: ${row.path}`); return null }
  const stat = await lstat(path).catch(() => null)
  if (!stat?.isFile()) { failures.push(`missing regular dependency: ${row.path}`); return null }
  if (!(await confinedRealPath(packetRoot, path))) { failures.push(`unsafe dependency path: ${row.path}`); return null }
  const bytes = await readFile(path)
  if (sha256(bytes) !== row.sha256) failures.push(`dependency hash mismatch: ${row.role}`)
  return bytes
}

function parseJson(bytes, role, failures) {
  if (!bytes) return null
  try { return JSON.parse(bytes.toString('utf8')) } catch (error) {
    failures.push(`invalid JSON dependency ${role}: ${error.message}`)
    return null
  }
}

async function sourceBytes(packetRoot, manifest, failures) {
  const entries = await Promise.all((manifest?.sources ?? []).map(async (source) => {
    const path = safePath(packetRoot, source.path)
    if (!path) { failures.push(`unsafe source path: ${source.path}`); return [source.source_id, null] }
    const stat = await lstat(path).catch(() => null)
    if (!stat?.isFile()) { failures.push(`missing regular source: ${source.path}`); return [source.source_id, null] }
    if (!(await confinedRealPath(packetRoot, path))) { failures.push(`unsafe source path: ${source.path}`); return [source.source_id, null] }
    return [source.source_id, await readFile(path, 'utf8')]
  }))
  return Object.fromEntries(entries)
}

function spineReviewFailures(review, receipt) {
  const expectedStatus = receipt.status === 'pending_clarification' ? 'needs_clarification' : 'accepted'
  const expected = {
    source_manifest_sha256: receipt.source_manifest_sha256,
    obligations_sha256: receipt.obligations_sha256,
    bindings_sha256: receipt.bindings_sha256,
    spine_sha256: receipt.spine_sha256,
    decisions_sha256: receipt.decisions_sha256,
    source_review_sha256: receipt.source_review_sha256,
  }
  return [
    ...(review?.status === expectedStatus ? [] : [`spine review is ${review?.status ?? 'missing'}; expected ${expectedStatus}`]),
    ...Object.entries(expected).flatMap(([field, digest]) => (
    review?.[field] === digest ? [] : [`spine review hash mismatch: ${field}`]
    )),
  ]
}

function sourceResolutionReviewFailures(review, receipt, expectedFeatureId) {
  const expected = {
    source_manifest_sha256: receipt.source_manifest_sha256, obligations_sha256: receipt.obligations_sha256,
    bindings_sha256: receipt.bindings_sha256, spine_sha256: receipt.spine_sha256,
    decisions_sha256: receipt.decisions_sha256, source_review_sha256: receipt.source_review_sha256,
  }
  return [
    ...(review?.status === 'needs_clarification' ? [] : ['source resolution review is not needs_clarification']),
    ...(review?.feature_id === (expectedFeatureId || receipt.feature_id) ? [] : ['source resolution review feature identity mismatch']),
    ...Object.entries(expected).flatMap(([field, digest]) => review?.[field] === digest ? [] : [`source resolution review hash mismatch: ${field}`]),
  ]
}

function featureIdentityFailures({ expectedFeatureId, receipt, manifest, ledger, spine, sourceReview, spineReview }) {
  const expected = expectedFeatureId || receipt?.feature_id
  const identities = [
    ['caller', expectedFeatureId || expected], ['receipt', receipt?.feature_id], ['manifest', manifest?.feature_id],
    ['ledger', ledger?.feature_id], ['spine', spine?.feature_key], ['source review', sourceReview?.feature_id],
    ['spine review', spineReview?.feature_id],
  ]
  return identities.flatMap(([role, value]) => (
    typeof value === 'string' && value === expected ? [] : [`feature identity mismatch: ${role} is ${value ?? 'missing'}; expected ${expected}`]
  ))
}

async function verifySourcePacket({ packetRoot, receipt, expectedFeatureId, bytesByRole, failures }) {
  const manifest = parseJson(bytesByRole.source_manifest, 'source_manifest', failures)
  const ledger = parseJson(bytesByRole.obligations, 'obligations', failures)
  const review = parseJson(bytesByRole.source_review, 'source_review', failures)
  const spineReview = parseJson(bytesByRole.spine_review, 'spine_review', failures)
  const spine = parseJson(bytesByRole.spine, 'spine', failures)
  if (!(manifest && ledger && review && spineReview && spine)) return
  failures.push(...featureIdentityFailures({ expectedFeatureId, receipt, manifest, ledger, spine, sourceReview: review, spineReview }))
  const sourceBytesById = await sourceBytes(packetRoot, manifest, failures)
  const pending = (ledger.obligations ?? []).filter((row) => row.required_client_journey?.status === 'unresolved')
  const checked = validateSourceObligations({
    manifest, manifestBytes: bytesByRole.source_manifest.toString('utf8'),
    ledger, ledgerBytes: bytesByRole.obligations.toString('utf8'), review, sourceBytesById,
  }, { allowPending: pending.length > 0 })
  failures.push(...checked.failures)
  if (receipt.status === 'accepted' && pending.length > 0) {
    if (!bytesByRole.clarification_coverage) failures.push('missing clarification authority dependency: clarification_coverage')
    const coverage = parseJson(bytesByRole.clarification_coverage, 'clarification_coverage', failures)
    const snapshot = parseJson(bytesByRole.decision_snapshot, 'decision_snapshot', failures)
    const pendingIds = new Set(pending.map((row) => row.obligation_id))
    const needsDecisions = (coverage?.mappings ?? []).some((row) => pendingIds.has(row.obligation_id) && row.disposition !== 'source_resolution')
    if (needsDecisions && !bytesByRole.raw_decisions) failures.push('missing clarification authority dependency: raw_decisions')
    const rawDecisions = bytesByRole.raw_decisions ? parseJson(bytesByRole.raw_decisions, 'raw_decisions', failures) : {}
    if (coverage && snapshot && rawDecisions) {
      if (JSON.stringify(snapshot.decisions) !== JSON.stringify(rawDecisions)) failures.push('decision snapshot does not match raw decisions')
      const priorReviewSha = bytesByRole.source_resolution_review ? sha256(bytesByRole.source_resolution_review) : null
      const priorReview = parseJson(bytesByRole.source_resolution_review, 'source_resolution_review', failures)
      if (priorReview) failures.push(...sourceResolutionReviewFailures(priorReview, receipt, expectedFeatureId))
      const resolved = resolvedSpineClarificationObligations({ coverage, pending, decisions: rawDecisions,
        spineReview, spineReviewSha256: sha256(bytesByRole.spine_review), sourceResolutionReviewSha256: priorReviewSha })
      failures.push(...resolved.failures)
    }
  }
  failures.push(...spineReviewFailures(spineReview, receipt))
  failures.push(...validateExecutionPacket({ receipt, bytesByRole, spine, ledger }))
  return { sourceManifest: manifest, sourceBytesById }
}

export async function verifySpineCoverageReceipt({ receipt, packetRoot, expectedFeatureId, requireAccepted = true, includeInputs = false }) {
  const failures = []
  if (receipt?.schema !== SCHEMA) failures.push(`invalid receipt schema: ${receipt?.schema ?? 'missing'}`)
  if (requireAccepted && receipt?.status !== 'accepted') failures.push(`receipt status is ${receipt?.status ?? 'missing'}`)
  if (requireAccepted && (receipt?.unresolved_obligation_ids ?? []).length) failures.push('accepted receipt has unresolved obligations')
  const roles = new Set()
  const bytesByRole = {}
  for (const row of receipt?.dependencies ?? []) {
    if (!ALLOWED_ROLES.has(row.role)) { failures.push(`unknown dependency role: ${row.role}`); continue }
    if (roles.has(row.role)) { failures.push(`duplicate dependency role: ${row.role}`); continue }
    roles.add(row.role)
    bytesByRole[row.role] = await readRegularDependency({ packetRoot, row, failures })
    const field = DIGEST_FIELDS[row.role]
    if (field && receipt[field] !== row.sha256) failures.push(`receipt digest mismatch: ${field}`)
  }
  for (const role of REQUIRED_ROLES) if (!roles.has(role)) failures.push(`missing dependency role: ${role}`)
  let sourceInputs = {}
  if (REQUIRED_ROLES.every((role) => bytesByRole[role])) {
    sourceInputs = await verifySourcePacket({ packetRoot, receipt, expectedFeatureId, bytesByRole, failures })
  }
  return { ok: failures.length === 0, failures, ...(includeInputs ? { bytesByRole, ...sourceInputs } : {}) }
}


function validateExecutionPacket({ receipt, bytesByRole, spine, ledger }) {
  const failures = []
  const bindings = parseJson(bytesByRole.bindings, 'bindings', failures)
  const snapshot = parseJson(bytesByRole.decision_snapshot, 'decision_snapshot', failures)
  const decisions = bytesByRole.raw_decisions ? parseJson(bytesByRole.raw_decisions, 'raw_decisions', failures) : {}
  if (bindings && Object.hasOwn(bindings, 'execution_projection')) {
    const typed = snapshot?.presence === 'present' && snapshot.decisions && typeof snapshot.decisions === 'object' && !Array.isArray(snapshot.decisions)
    if (!typed || !bytesByRole.raw_decisions) failures.push('projected authority requires typed present decision snapshot and raw decisions')
    if (!typed || JSON.stringify(snapshot.decisions) !== JSON.stringify(decisions)) failures.push('decision snapshot does not match raw decisions')
    const projection = compileSpineExecutionProjection({ spine, obligationLedger: ledger, bindings, decisions,
      authority: { featureId: receipt.feature_id, dependencyDigests: receipt } })
    failures.push(...projection.failures)
  } else failures.push(...legacyExclusionFailures({ spine, obligationLedger: ledger, bindings, decisions }))
  return failures
}


async function confinedRealPath(root, path) {
  const [actualRoot, actualPath] = await Promise.all([realpath(root), realpath(path)])
  const rel = relative(actualRoot, actualPath)
  return Boolean(rel) && !rel.startsWith('..') && !isAbsolute(rel)
}
