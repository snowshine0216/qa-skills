import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'

export const DAY_MS = 24 * 60 * 60 * 1000
export const RETENTION_HORIZONS = '90d/400d/24m'
export const DELETION_MANIFEST_SCHEMA = 'customer-defect-triage/deletion-manifest/v1'
export const HOLD_KINDS = Object.freeze(['unresolved', 'open', 'investigation'])
export const UNRESOLVED_KINDS = Object.freeze([
  'unresolved-command', 'uncertain-write', 'open-lifecycle', 'investigation-hold',
])

const CLASS_BY_KIND = Object.freeze({
  'sanitized-trace': 'detailed-sanitized',
  'sanitized-cost': 'detailed-sanitized',
  'prompt-input': 'detailed-sanitized',
  'structured-model-output': 'detailed-sanitized',
  'proposal-outcome': 'lifecycle-audit',
  'human-override': 'lifecycle-audit',
  'processed-by': 'lifecycle-audit',
  processedBy: 'lifecycle-audit',
  'jira-receipt': 'lifecycle-audit',
  'linked-audit': 'lifecycle-audit',
  'aggregate-report': 'aggregate',
  'version-registry': 'aggregate',
  'calibration-summary': 'aggregate',
  'deletion-manifest': 'aggregate',
  'unresolved-command': 'unresolved',
  'uncertain-write': 'unresolved',
  'open-lifecycle': 'unresolved',
  'investigation-hold': 'unresolved',
})

const HORIZON = Object.freeze({
  'detailed-sanitized': { days: 90, field: 'eligibleAt' },
  'lifecycle-audit': { days: 400, field: 'closedAt' },
  aggregate: { months: 24, field: 'eligibleAt' },
})

export const retentionClass = (kind) => CLASS_BY_KIND[kind] ?? null

export const anchorField = (artifactClass) => HORIZON[artifactClass]?.field ?? 'eligibleAt'

export const addUtcMonths = (stamp, months) => {
  const date = new Date(stamp)
  return new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth() + months,
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  )).toISOString()
}

export const horizonInstant = (artifact) => {
  const spec = HORIZON[retentionClass(artifact.kind)]
  const stamp = spec ? artifact[spec.field] : null
  if (!spec || !stamp) return Number.POSITIVE_INFINITY
  return spec.months
    ? Date.parse(addUtcMonths(stamp, spec.months))
    : Date.parse(stamp) + spec.days * DAY_MS
}

export const reachedHorizon = (artifact, now) => Date.parse(now) >= horizonInstant(artifact)

export const artifactHash = (artifact) => artifact.hash ?? sha256(canonicalJson({
  id: artifact.id,
  kind: artifact.kind,
  eligibleAt: artifact.eligibleAt ?? null,
  closedAt: artifact.closedAt ?? null,
}))
