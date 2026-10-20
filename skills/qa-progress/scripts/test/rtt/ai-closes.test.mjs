import { readFileSync } from 'node:fs'
import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY2, DAY3 } from '../confirm/fixtures/confirm-space.mjs'
import { AI_SOURCES, FIRST_RUN_BOUND, OCT20_CLOSES, aiClosePackage, aiCloseSpace, aiClosesJql, candidatesJql, closedDefect,
  labelled, storedCandidate, withFailingLastCandidatePage } from './fixtures/ai-close-package.mjs'

// T13-03 (spec (b)/(d), amendment R10): the read-only Jira sources `ai-closes` (label query) and
// `ai-close-candidates` (miss check) store qa-progress-ai-close-candidate records; `status --views ai-closes` lists them.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiCloseSpace(); spaces.push(space); return space }

const receiptOf = (statusResult, sourceId) => statusResult.inventories.find(item => item.sourceId === sourceId).receipt
const rowsOf = async (space, asOf = DAY3) => (await space.aiStatus(asOf))['ai-closes'].rows

test('T13-03 the JQL strings match spec (d) exactly; the first run asks from periodStart as New York wall time', async () => {
  const space = open()
  const collected = await space.collectAiCloses(DAY1, aiClosePackage({ candidates: OCT20_CLOSES }))
  expect(collected).toMatchObject({ exitCode: 0, disposition: 'complete' })
  const status = await space.aiStatus(DAY1, [])
  expect(receiptOf(status, 'ai-closes').definition.query).toBe(
    'labels = ai-fix-confirmation AND issuetype = Defect AND statusCategory = Done AND resolved >= "2026-09-30 12:00" ORDER BY resolved ASC')
  expect(receiptOf(status, 'ai-close-candidates').definition.query).toBe(
    'issuetype = Defect AND statusCategory = Done AND status CHANGED BY 5c6689ca27daf22edc5dc5be AFTER "2026-09-30 12:00" ' +
    'AND (labels IS EMPTY OR labels != ai-fix-confirmation) ORDER BY resolved DESC')
  expect(aiClosesJql(FIRST_RUN_BOUND)).toBe(receiptOf(status, 'ai-closes').definition.query)
})

test('T13-03 R10 later runs ask the miss check from the last successful run start minus 2 days, as New York wall time', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: OCT20_CLOSES }))
  // DAY1 2026-10-21T07:00+08:00 − 2 days = 2026-10-19T07:00+08:00 = 2026-10-18 19:00 in New York (EDT).
  const failed = await space.collectAiCloses(DAY2, aiClosePackage({ candidatesAfter: '2026-10-18 19:00', candidateError: 503 }))
  expect(failed).toMatchObject({ exitCode: 0, disposition: 'partial' })
  // A failed read is not a successful run: the cursor stays DAY1.
  const third = await space.collectAiCloses(DAY3, aiClosePackage({ candidatesAfter: '2026-10-18 19:00' }))
  expect(third).toMatchObject({ exitCode: 0, disposition: 'complete' })
  expect(receiptOf(await space.aiStatus(DAY3, []), 'ai-close-candidates').definition.query)
    .toBe(candidatesJql('2026-10-18 19:00'))
  const fourth = await space.collectAiCloses('2026-10-24T07:00:00+08:00', aiClosePackage({ candidatesAfter: '2026-10-20 19:00' }))
  expect(fourth).toMatchObject({ disposition: 'complete' })
})

test('T13-03 R10 the sources are search-only: no changelog read, and no Jira write path exists in the modules', async () => {
  const space = open()
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [labelled(92001, 'SYN-201', { resolved: '2026-10-20T09:00:00.000+0800' })],
    candidates: OCT20_CLOSES }))
  const status = await space.aiStatus(DAY1, [])
  for (const { sourceId } of AI_SOURCES) expect(receiptOf(status, sourceId).history).toEqual({ status: 'not-required', issues: [] })
  for (const path of ['../../lib/rtt/ai-closes.mjs', '../../lib/inventory/ai-close.mjs', '../../lib/confirm/ai-close.mjs']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    expect(source, path).not.toMatch(/jira\/client|jiraRequest|adapters\.mjs|'(?:PUT|POST|DELETE)'|transitions|\/rest\/api/)
  }
})

test('T13-03 records keep the key, signal, label, status, resolution and resolvedAt converted to UTC+8; keys are de-duplicated', async () => {
  const space = open()
  const nyResolved = closedDefect(91005, 'SYN-105', { resolved: '2026-10-19T20:55:00.000-0400', resolution: 'Duplicate' })
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: [labelled(92001, 'SYN-201', { resolved: '2026-10-20T09:00:00.000+0800' })],
    candidatePages: [[nyResolved, OCT20_CLOSES[0]], [OCT20_CLOSES[0]]] }))
  expect(await rowsOf(space, DAY1)).toEqual([
    { issueKey: 'SYN-201', signal: 'label', status: 'Done', resolution: 'Fixed', resolvedAt: '2026-10-20T09:00:00+08:00',
      state: 'counted-by-label', batchId: null, itemNo: null },
    { issueKey: 'SYN-105', signal: 'miss-scan', status: 'Done', resolution: 'Duplicate', resolvedAt: '2026-10-20T08:55:00+08:00',
      state: 'unanswered', batchId: null, itemNo: null },
    { issueKey: 'SYN-101', signal: 'miss-scan', status: 'Done', resolution: 'Not Reproducible', resolvedAt: '2026-10-20T08:32:00+08:00',
      state: 'unanswered', batchId: null, itemNo: null }])
  const candidates = (await space.aiStatus(DAY1, [])).inventories.find(item => item.sourceId === 'ai-close-candidates')
  expect(candidates).toMatchObject({ currentMatches: 2 })
  expect(candidates.members.map(member => member.key)).toEqual(['SYN-101', 'SYN-105'])
})

test('T13-03 every resolution counts: each labelled close is counted by its label', async () => {
  const space = open()
  const resolutions = ['Fixed', 'Not Reproducible', 'Duplicate', 'Will Not Fix', 'Workaround', null]
  await space.collectAiCloses(DAY1, aiClosePackage({ labelledIssues: resolutions.map((resolution, index) =>
    labelled(93000 + index, `SYN-30${index}`, { resolved: `2026-10-20T0${index}:00:00.000+0800`, resolution })) }))
  const rows = await rowsOf(space, DAY1)
  expect(rows.map(row => [row.resolution, row.state])).toEqual(resolutions.map(resolution => [resolution, 'counted-by-label']).reverse())
})

test('T13-03 a record appends a revision only when its candidate facts change; firstSeenAt is kept across revisions', async () => {
  const space = open()
  const revisionsOf = async () => Promise.all(OCT20_CLOSES.map(async issue => (await storedCandidate(space, issue.key)).history.length))
  await space.collectAiCloses(DAY1, aiClosePackage({ candidates: OCT20_CLOSES }))
  await space.collectAiCloses(DAY2, aiClosePackage({ candidatesAfter: '2026-10-18 19:00', candidates: OCT20_CLOSES }))
  expect(await revisionsOf()).toEqual([1, 1, 1, 1])
  const relabelled = labelled(91002, 'SYN-102', { resolved: '2026-10-20T08:40:00.000+0800' })
  await space.collectAiCloses(DAY3, aiClosePackage({ labelledIssues: [relabelled], candidatesAfter: '2026-10-19 19:00' }))
  expect(await revisionsOf()).toEqual([1, 2, 1, 1])
  expect((await storedCandidate(space, 'SYN-102')).snapshot).toMatchObject({ signal: 'label', firstSeenAt: DAY1 })
  expect((await rowsOf(space)).find(row => row.issueKey === 'SYN-102')).toMatchObject({ signal: 'label', state: 'counted-by-label' })
})

test('T13-03 review NB1 candidates from a partial read are still saved', async () => {
  const space = open()
  const collected = await space.collectAiCloses(DAY1, withFailingLastCandidatePage(aiClosePackage({ candidates: [OCT20_CLOSES[0]] })))
  expect(collected).toMatchObject({ exitCode: 0, disposition: 'partial' })
  expect((await rowsOf(space, DAY1)).map(row => row.issueKey)).toEqual(['SYN-101'])
})

test('T13-03 R10 a miss-check bound in the repeated 11-01 hour is written "2026-11-01 00:59" in the query', async () => {
  const space = open()
  // Cursor 2026-11-03T13:30+08:00 − 2 days = 2026-11-01T13:30+08:00 = 01:30 EDT, inside the repeated hour.
  await space.collectAiCloses('2026-11-03T13:30:00+08:00', aiClosePackage())
  const second = await space.collectAiCloses('2026-11-04T07:00:00+08:00', aiClosePackage({ candidatesAfter: '2026-11-01 00:59' }))
  expect(second).toMatchObject({ exitCode: 0, disposition: 'complete' })
  expect(receiptOf(await space.aiStatus('2026-11-04T07:00:00+08:00', []), 'ai-close-candidates').definition.query)
    .toBe(candidatesJql('2026-11-01 00:59'))
})

test('T13-03 rtt-eligible is no longer a source, and the rtt view reads "unavailable (replaced by ai-closes)"', async () => {
  const space = open()
  const collected = await space.collect({ now: DAY1, actor: 'qa-progress-collector', principal: 'fixture-package-reader',
    periodStart: '2026-10-01T00:00:00+08:00', sources: [{ sourceId: 'rtt-eligible' }] }, aiClosePackage())
  expect(collected).toMatchObject({ exitCode: 1, error: 'UNSUPPORTED_SOURCE' })
  expect((await space.status({ sources: [], asOf: DAY1, views: ['rtt'] })).rtt).toBe('unavailable (replaced by ai-closes)')
})
