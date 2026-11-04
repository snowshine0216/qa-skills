import { afterEach, beforeEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { localFixture, localSource, catalog } from './fixtures/local.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { liveSyncCapabilities } from '../../../lib/dashboard/sync/capabilities.mjs'

// A Jira configuration that resolves but points at nothing reachable: proves resolution, never a network read.
const JIRA = { JIRA_BASE_URL: 'https://strategyagile.atlassian.net', JIRA_EMAIL: 'fixture@example.invalid', JIRA_API_TOKEN: 'fixture-not-a-token' }
const saved = {}
const cleanup = []
beforeEach(() => { for (const [key, value] of Object.entries(JIRA)) { saved[key] = process.env[key]; process.env[key] = value } })
afterEach(() => {
  for (const close of cleanup.splice(0).reverse()) close()
  for (const key of Object.keys(JIRA)) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key] }
})
const LIVE_IDS = ['jira-rtt-verification', 'jira-rca-candidates', 'github-automation-prs', 'jira-issue-attribution', 'local-feature-execution']

it('never resolves live provider capabilities inside the executor, even when Jira credentials are configured', () => {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  catalog(fixture, [localSource(fixture, 'only-local')])
  const executor = createSyncExecutor(fixture)
  cleanup.push(() => executor.close())
  expect(executor.catalog().map(source => source.id)).toEqual(['only-local'])
  expect(executor.catalog().some(source => LIVE_IDS.includes(source.id))).toBe(false)
  expect(executor.unavailable().map(entry => entry.reason)).toEqual(expect.arrayContaining(['RTT_UNAVAILABLE', 'RCA_UNAVAILABLE']))
})

it('resolves the live capability set only at the explicit serve boundary', () => {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  const live = liveSyncCapabilities(fixture.root)
  expect(Object.keys(live).sort()).toEqual(['attribution', 'feature', 'github', 'rca', 'rtt'])
  expect(live.rtt).toMatchObject({ mode: 'live', site: 'strategyagile.atlassian.net' })
  expect(live.rca).toMatchObject({ mode: 'live' })
})
