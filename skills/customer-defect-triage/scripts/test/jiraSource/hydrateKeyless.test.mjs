// QA regression (fixture-keyless.log): Jira returned an issue with no key and
// hydrateKeys crashed in its sort ("Cannot read properties of undefined
// (reading 'localeCompare')"), so the hour degraded with issueKeys: [].
import { expect, it } from 'vitest'
import { hydrateKeys, requestedKeyOf } from '../../lib/jiraSource/hydrate.mjs'

const UPDATED = '2026-10-10T02:00:00.000Z'
const deps = (keyless) => ({
  getIssue: async (_config, key) => (key === keyless
    ? { fields: { updated: UPDATED } }
    : { key, fields: { updated: UPDATED } }),
  getAllIssueComments: async () => [],
  getAllIssueChangelog: async () => [],
  sleep: async () => {},
})

it('sorts a keyless payload by its requested key and remembers that key', async () => {
  const issues = await hydrateKeys({}, ['BI-102', 'BI-101', 'BI-100'], deps('BI-101'), { asOf: '2026-10-10T03:00:00.000Z' })
  expect(issues.map(requestedKeyOf)).toEqual(['BI-100', 'BI-101', 'BI-102'])
  expect(issues[1].issue.key).toBeUndefined()
})
