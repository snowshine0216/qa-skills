import { LIVE_ACCOUNT_IDS } from '../../lib/owner/liveRoster.mjs'
export const NOW = '2026-10-21T01:00:00.000Z'
export const OLD = '2026-10-07T01:00:00.000Z'
export const OWNER = LIVE_ACCOUNT_IDS.yaolli
export const OTHER = LIVE_ACCOUNT_IDS.xuyin
export const row = (issueKey = 'BCVE-1', fields = {}) => ({
  issueKey, project: { key: issueKey.split('-')[0] }, summary: `Fixture ${issueKey}`,
  inTriage: true, status: { name: 'Open', statusCategory: { key: 'new' } },
  lastMeaningfulProgressAt: OLD, enteredAt: '2026-09-01T00:00:00.000Z',
  currentAssignee: { accountId: OWNER, displayName: 'yaoli' },
  noProgressComment: { schemaVersion: 'no-progress-comment/v1', state: 'ineligible' },
  ...fields,
})
export const projection = (rows = [row()]) => ({
  rows, revision: 'hour-1', generatedAt: NOW, jiraBaseUrl: 'https://jira.example.test',
  health: { status: 'ok', freshness: NOW },
})
export const largeProjection = () => projection([
  ...Array.from({ length: 76 }, (_, n) => row(`BCVE-${String(n + 1).padStart(3, '0')}`)),
  row('BCDA-99', { currentAssignee: { accountId: OTHER, displayName: 'xuyin' } }),
  row('BI-99', { currentAssignee: { accountId: 'support', displayName: 'Support' } }),
])
