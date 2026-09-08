import { computeAnalytics } from '../analytics/compute.mjs'
import { writeAnalyticsSnapshot } from '../analytics/write.mjs'

export async function persistRefreshAnalytics(staging, snapshotId, analyticsInput) {
  return writeAnalyticsSnapshot(staging, computeAnalytics({
    ...(analyticsInput ?? { findings: [], census: undefined }),
    snapshotId,
  }))
}
