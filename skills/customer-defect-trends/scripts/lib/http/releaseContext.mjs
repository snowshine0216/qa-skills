const CONTEXT_FIELDS = Object.freeze([
  'snapshotId', 'reviewRevision', 'lineageRevision', 'featureRelease',
  'bundleVersion', 'caseRevision', 'definitionVersion',
])

const object = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
const nullableString = (value) => value == null || typeof value === 'string'
const present = (value, key) => Object.hasOwn(value, key)
const safeSegment = (value) => value == null || (
  typeof value === 'string' && value !== ''
  && !value.includes('/') && !value.includes('\\') && !value.includes('..')
  && !/[\u0000-\u001f\u007f]/.test(value)
)

const validContext = (value) => object(value)
  && CONTEXT_FIELDS.every((key) => present(value, key))
  && safeSegment(value.snapshotId)
  && (value.reviewRevision == null || Number.isInteger(value.reviewRevision))
  && nullableString(value.lineageRevision)
  && (value.featureRelease == null || isReleaseToken(value.featureRelease))
  && safeSegment(value.bundleVersion)
  && nullableString(value.caseRevision)
  && nullableString(value.definitionVersion)

const singleAlias = (params, name) => {
  const values = params.getAll(name)
  if (new Set(values).size > 1) return { error: 'invalid_query' }
  if (values.length > 0 && values[0] === '') return { error: 'invalid_query' }
  return { value: values[0] || undefined }
}

export function buildReleaseContext({ current, projection, bundle, caseRevision = null } = {}) {
  const cohort = bundle?.cohort ?? {}
  return Object.freeze({
    snapshotId: cohort.snapshotId ?? projection?.snapshotId ?? current?.snapshotId ?? null,
    reviewRevision: Number.isFinite(current?.reviewRevision)
      ? current.reviewRevision
      : (Number.isFinite(projection?.reviewRevision) ? projection.reviewRevision : null),
    lineageRevision: cohort.attributionRevision ?? null,
    featureRelease: bundle?.release ?? cohort.featureRelease ?? projection?.featureRelease ?? null,
    bundleVersion: bundle?.version ?? projection?.bundleVersion ?? null,
    caseRevision,
    definitionVersion: cohort.definitionPolicy ?? null,
  })
}

export function sameReleaseContext(left, right) {
  return CONTEXT_FIELDS.every((key) => left?.[key] === right?.[key])
}

export function isRetainedPublication(manifest, snapshotId) {
  return manifest?.snapshotId === snapshotId
    && Number.isFinite(manifest.reviewRevision)
    && typeof manifest.digest === 'string'
    && manifest.digest !== ''
    && isFullRefreshComplete(manifest)
}

export function parseReleaseRequest(url) {
  const release = singleAlias(url.searchParams, 'release')
  const bundleVersion = singleAlias(url.searchParams, 'bundleVersion')
  const encoded = singleAlias(url.searchParams, 'context')
  if (release.error || bundleVersion.error || encoded.error) return { error: 'invalid_query' }
  if (release.value && !isReleaseToken(release.value)) return { error: 'invalid_query' }
  if (bundleVersion.value && !safeSegment(bundleVersion.value)) return { error: 'invalid_query' }
  if (!encoded.value) return { release: release.value, bundleVersion: bundleVersion.value, context: null }
  let context
  try { context = JSON.parse(encoded.value) } catch { return { error: 'invalid_query' } }
  if (!validContext(context)) return { error: 'invalid_query' }
  if (release.value && release.value !== context.featureRelease) return { error: 'invalid_query' }
  if (bundleVersion.value && bundleVersion.value !== context.bundleVersion) return { error: 'invalid_query' }
  return {
    release: release.value ?? context.featureRelease,
    bundleVersion: bundleVersion.value ?? context.bundleVersion,
    context,
  }
}

export async function resolvePinnedReleaseContext({ requested, loadPinned, loadCurrent }) {
  const actual = await loadCurrent()
  if (!requested) return actual
  const pinned = await loadPinned(requested)
  if (pinned && sameReleaseContext(requested, pinned.context)) return pinned
  return { error: 'stale_context', expected: requested, actual: actual?.context ?? null }
}
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { isFullRefreshComplete } from '../refresh/status.mjs'
