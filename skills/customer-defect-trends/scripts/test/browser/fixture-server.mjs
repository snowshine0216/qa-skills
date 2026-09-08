import { createTrendsServer } from '../../lib/http/server.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { applyDrafts } from '../../lib/projection/withDrafts.mjs'
import {
  majorityLabeledRecords, overlayDrafts, syntheticCustomerIndex, syntheticIssuePreview,
  unlabeledRecords,
} from './fixtures/manager.mjs'
import { FIXTURE_CURRENT, fixtureAnalytics } from './fixtures/quantitative.mjs'

const listen = (server) => new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolve)
})

export const startFixtureServer = async () => {
  const unlabeled = unlabeledRecords()
  const majority = majorityLabeledRecords()
  const drafts = overlayDrafts(unlabeled)
  // INC999 is planted only as this comment. Display names stay Acme Fixture Co
  // and Beta Fixture; the standing page must never leak the token.
  const index = syntheticCustomerIndex(majority)
  const previews = {
    '0-labeled': syntheticIssuePreview(unlabeled),
    'majority-labeled': syntheticIssuePreview(majority),
    'draft-filled': syntheticIssuePreview(unlabeled),
  }
  const emptyRegistries = { deliverySurface: [], capability: [] }
  const analytics = fixtureAnalytics()
  const projections = {
    '0-labeled': projectRecords(unlabeled, emptyRegistries, index, FIXTURE_CURRENT, analytics),
    'majority-labeled': projectRecords(majority, emptyRegistries, index, FIXTURE_CURRENT, analytics),
    'draft-filled': projectRecords(
      applyDrafts(unlabeled, drafts),
      emptyRegistries,
      index,
      FIXTURE_CURRENT,
      analytics,
    ),
  }
  const records = {
    '0-labeled': unlabeled,
    'majority-labeled': majority,
    'draft-filled': unlabeled,
  }
  const draftLists = {
    '0-labeled': [],
    'majority-labeled': [],
    'draft-filled': drafts,
  }
  let fixture = 'majority-labeled'
  const currentRecords = () => records[fixture]
  const byKey = () => new Map(currentRecords().map((record) => [record.key, record]))
  let keys = byKey()
  const server = createTrendsServer({
    current: FIXTURE_CURRENT,
    readProjection: async () => projections[fixture],
    listRecords: async () => currentRecords(),
    readRecord: async (key) => keys.get(key) ?? null,
    listDrafts: async () => draftLists[fixture] ?? [],
    readCustomerIndex: async () => index,
    readIssuePreview: async () => previews[fixture],
    jiraBrowseBase: 'https://strategyagile.atlassian.net',
    readMetrics: async () => analytics,
    readMetric: async (metricId) => {
      const metric = analytics.metrics.find((row) => row.metricId === metricId)
      if (!metric) return null
      return { metric, membership: analytics.memberships[metricId] ?? null }
    },
    readInvestigation: async () => analytics.investigation,
    readPrevention: async () => analytics.prevention,
  })
  await listen(server)
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    use(name) {
      fixture = name
      keys = byKey()
    },
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  }
}
