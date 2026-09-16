import { digestOf } from '../delivery/digest.mjs'
import { readinessForMetric } from './compatibility.mjs'

const countOf = (part) => {
  if (part == null) return null
  if (Number.isFinite(part.count)) return part.count
  if (Number.isFinite(part.quantity)) return part.quantity
  return null
}

const membershipHash = (part) => {
  if (part?.membershipDigest) return part.membershipDigest
  if (Array.isArray(part?.ids)) return digestOf([...part.ids].sort())
  return null
}

const missingnessOf = (missingness) => (
  missingness == null ? null : {
    count: missingness.count,
    reason: missingness.reason,
    idsDigest: membershipHash(missingness),
  }
)

export function summarizeMetrics(metrics) {
  return (metrics ?? []).map((metric) => ({
    metricId: metric.metricId,
    status: metric.status,
    value: metric.value,
    reason: metric.reason,
    numeratorCount: countOf(metric.numerator),
    denominatorCount: countOf(metric.denominator),
    window: metric.window ? { ...metric.window } : null,
    eligibility: metric.eligibility ?? null,
    unit: metric.unit ?? null,
    definitionVersion: metric.definitionVersion ?? null,
    measurementKind: metric.measurementKind ?? null,
    readiness: readinessForMetric(metric),
    missingness: missingnessOf(metric.missingness),
    acquisitionReason: metric.acquisitionReason ?? null,
    scopeDigest: metric.scopeDigest ?? null,
    sourceIds: [...(metric.sourceIds ?? [])],
    numeratorDigest: membershipHash(metric.numerator),
    denominatorDigest: membershipHash(metric.denominator),
  }))
}

export function summarizeOverlapForExport(overlap) {
  return {
    tCount: overlap?.tCount ?? 0,
    cCount: overlap?.cCount ?? 0,
    oCount: overlap?.oCount ?? 0,
    unionCount: overlap?.unionCount ?? 0,
  }
}

export function exportOverlap(overlap) {
  return summarizeOverlapForExport(overlap)
}
