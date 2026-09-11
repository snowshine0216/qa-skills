import { summarizeDecisions } from '../classification/readerState.mjs'
import { projectCustomerRanking } from '../customer/rank.mjs'
import { CURRENT_CALENDAR_POLICY } from '../series/calendarPolicy.mjs'
import { overlayCohortCensus } from './deliveryCalendar.mjs'
import { projectFeatures } from './features.mjs'
import { projectHealth } from './health.mjs'
import { projectQuantitative } from './quantitative.mjs'
import { projectRanking } from './rank.mjs'
import { projectRca } from './rca.mjs'
import { LEAD_TIME_CAPTION, projectReleases } from './release.mjs'
import { projectStrip } from './strip.mjs'

export const MANAGER_SCHEMA_VERSION = 'customer-defect-trends-manager/v1'

const RANKING_CAPTION = 'bar totals may exceed ticket count'

function analyticsProjection(pointer, analyticsBundle) {
  const quantitative = projectQuantitative(analyticsBundle ?? {})
  const metrics = Array.isArray(analyticsBundle?.metrics) ? analyticsBundle.metrics : []
  return {
    snapshotId: analyticsBundle?.snapshotId ?? metrics[0]?.snapshotId ?? pointer.snapshotId ?? null,
    ...quantitative,
  }
}

export function projectRecords(
  records,
  registries = { deliverySurface: [], capability: [] },
  customerIndex = null,
  pointer = {},
  analyticsBundle,
  delivery,
  featureSidecars,
  introductionDrafts,
) {
  void registries
  return {
    schemaVersion: MANAGER_SCHEMA_VERSION,
    calendarPolicyVersion: CURRENT_CALENDAR_POLICY,
    snapshotId: pointer.snapshotId ?? null,
    reviewRevision: Number.isFinite(pointer.reviewRevision) ? pointer.reviewRevision : 0,
    strip: projectStrip(records),
    rankings: {
      deliverySurface: projectRanking(records, 'deliverySurface'),
      capability: projectRanking(records, 'capability'),
      customer: projectCustomerRanking(records, customerIndex),
    },
    releases: projectReleases(records, overlayCohortCensus(delivery, featureSidecars)),
    rca: projectRca(records),
    decisions: summarizeDecisions(records),
    captions: {
      leadTime: LEAD_TIME_CAPTION,
      ranking: RANKING_CAPTION,
    },
    health: projectHealth({
      pointer,
      current: pointer,
      sourceFailures: analyticsBundle?.sourceFailures,
    }),
    analytics: analyticsProjection(pointer, analyticsBundle),
    features: projectFeatures(featureSidecars, pointer, introductionDrafts),
  }
}
