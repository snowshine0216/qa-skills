import { join } from 'node:path'

export function assertSafeMetricId(metricId) {
  if (typeof metricId !== 'string' || metricId.includes('/') || metricId.includes('\\') || metricId.includes('..')) {
    throw new Error(`unsafe metricId: ${metricId}`)
  }
  return metricId
}

export function analyticsDir(snapshotRoot) {
  return join(snapshotRoot, 'analytics')
}

export function analyticsMetricsPath(snapshotRoot) {
  return join(analyticsDir(snapshotRoot), 'metrics.json')
}

export function analyticsFamiliesPath(snapshotRoot) {
  return join(analyticsDir(snapshotRoot), 'families.json')
}

export function analyticsMatrixPath(snapshotRoot) {
  return join(analyticsDir(snapshotRoot), 'matrix.json')
}

export function analyticsMembershipPath(snapshotRoot, metricId) {
  return join(analyticsDir(snapshotRoot), 'memberships', `${assertSafeMetricId(metricId)}.json`)
}

export function deliveryCensusPath(snapshotRoot) {
  return join(snapshotRoot, 'delivery', 'census.json')
}
