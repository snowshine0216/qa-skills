import { projectCustomerRanking } from '../customer/rank.mjs'
import { projectRanking } from './rank.mjs'
import { projectRca } from './rca.mjs'
import { LEAD_TIME_CAPTION, projectReleases } from './release.mjs'
import { projectStrip } from './strip.mjs'

export const MANAGER_SCHEMA_VERSION = 'customer-defect-trends-manager/v1'

const RANKING_CAPTION = 'bar totals may exceed ticket count'

export function projectRecords(
  records,
  registries = { deliverySurface: [], capability: [] },
  customerIndex = null,
) {
  void registries
  return {
    schemaVersion: MANAGER_SCHEMA_VERSION,
    strip: projectStrip(records),
    rankings: {
      deliverySurface: projectRanking(records, 'deliverySurface'),
      capability: projectRanking(records, 'capability'),
      customer: projectCustomerRanking(records, customerIndex),
    },
    releases: projectReleases(records),
    rca: projectRca(records),
    captions: {
      leadTime: LEAD_TIME_CAPTION,
      ranking: RANKING_CAPTION,
    },
  }
}
