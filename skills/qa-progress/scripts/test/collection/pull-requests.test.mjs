import { afterEach, expect, test } from 'vitest'
import { PR_QUERY, githubPackage } from './fixtures/github-package.mjs'
import { FIRST_CAPTURE, collectRequest, workspace } from './fixtures/workspace.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = workspace(); spaces.push(space); return space }
const PR_SOURCES = [{ sourceId: 'automation-prs' }]

test('AC06 only the exact web-dossier author+label query is read, across every PR state, as delivery evidence only', async () => {
  const space = open()
  const collected = await space.collect(collectRequest(FIRST_CAPTURE, { sources: PR_SOURCES }), githubPackage())
  expect(collected).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const status = await space.status({ sources: PR_SOURCES, asOf: FIRST_CAPTURE, views: ['pr-tags'] })
  const [prs] = status.inventories
  // T13-01: only the merged in-scope PR gets a detail read (G2: the package retains its pull-detail page).
  expect(prs.receipt.details).toEqual({ inScope: 1, ok: 1, unavailable: [] })
  expect(status['pr-tags'].pullRequests.map(item => [item.number, item.detail.state, item.suggested.loc])).toEqual([[101, 'ok', 15]])
  expect(prs.receipt.definition).toMatchObject({ query: PR_QUERY, site: 'github.com', secretNames: ['GH_TOKEN'] })
  expect(prs.receipt.search).toMatchObject({ status: 'complete', terminalReached: true, searchCap: 1000, omissions: [] })
  expect(prs.members.map(member => [member.key, member.state])).toEqual([['web-dossier#101', 'merged'],
    ['web-dossier#102', 'closed-unmerged'], ['web-dossier#103', 'open'], ['web-dossier#104', 'draft']])
  expect(prs.members.every(member => member.delivery.verification === 'not-established')).toBe(true)
  expect(prs.members.every(member => member.classification.value === 'unknown')).toBe(true)
})

test('AC06 a capped or short search is partial with explicit omissions, never a complete population', async () => {
  const space = open()
  const capped = [{ query: PR_QUERY, pages: [{ page: 1, response: { total_count: 1205, items: [] } }] }]
  await space.collect(collectRequest(FIRST_CAPTURE, { sources: PR_SOURCES }), githubPackage(capped))
  const [prs] = (await space.status({ sources: PR_SOURCES, asOf: FIRST_CAPTURE })).inventories
  expect(prs).toMatchObject({ status: 'partial', currentMatches: null, completeWatermark: null })
  expect(prs.receipt.search.omissions).toEqual([{ code: 'search-cap', reportedTotal: 1205, readable: 1000 },
    { code: 'page-ended-early', page: 1, acquired: 0 }])
})
