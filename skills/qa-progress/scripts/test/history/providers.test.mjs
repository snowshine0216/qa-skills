import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { captureHistory } from '../../lib/history/capture.mjs'
const roots = []
const root = () => { const path = realpathSync(mkdtempSync(join(tmpdir(), 'history-provider-'))); roots.push(path); return path }
afterEach(() => roots.forEach(path => rmSync(path, { recursive: true, force: true })))
const input = sourceId => ({ captureId: 'capture', from: '2026-10-19', until: '2026-10-26',
  timeZone: 'Asia/Shanghai', actor: 'fixture', principal: 'fixture', sources: [{ sourceId }] })
const pr = number => ({ id: number, number, title: 'private customer name is withheld', pull_request: {}, user: { login: 'private' } })
const detail = async () => ({ merged_at: '2026-10-20T00:00:00Z' })
test('history keeps earlier GitHub pages on later errors and marks incomplete results explicitly', async () => {
  let pages = 0
  const github = Object.assign(async () => { pages++
    if (pages > 1) throw Object.assign(new Error('failure'), { status: 503 })
    return { items: [pr(1)], total_count: 101, incomplete_results: true }
  }, { pullDetail: detail })
  const result = await captureHistory(input('automation-prs'), { fixtureRoot: root(), readers: { github } })
  expect(result.sources[0]).toMatchObject({ read: 'partial', historicalCoverage: 'partial', terminalReached: false })
  expect(result.sources[0].observations).toHaveLength(1)
  expect(result.sources[0].pages).toHaveLength(1)
  expect(result.sources[0].gaps.map(gap => gap.code)).toContain('incomplete-results')
  expect(JSON.stringify(result)).not.toContain('private customer')
  expect(JSON.stringify(result)).not.toContain('authorLogin')
})

test('qa-plans capture hashes exact source bytes and withholds malformed Summary totals', async () => {
  const { writeRun } = await import('../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs')
  const { historyQaPlansRead } = await import('../../lib/history/qa-plans.mjs')
  const { readFileSync, writeFileSync } = await import('node:fs')
  const plans = root(), path = writeRun(plans, { start: '2026-10-20 10:00' })
  const valid = await captureHistory(input('qa-plans'), { fixtureRoot: root(), readers: { qaPlans: historyQaPlansRead(plans) } })
  expect(valid.sources[0].observations[0].payload.sourceBytesHash).toMatch(/^[a-f0-9]{64}$/)
  writeFileSync(path, readFileSync(path, 'utf8').replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 9 | 2 | 1 | 1 | 12 |'))
  const invalid = await captureHistory(input('qa-plans'), { fixtureRoot: root(), readers: { qaPlans: historyQaPlansRead(plans) } })
  expect(invalid.sources[0].observations).toEqual([])
  expect(invalid.sources[0].gaps).toContainEqual(expect.objectContaining({ code: 'run-malformed' }))
})

test.each(['terminal', 'repeat', 'error'])('Jira %s traversal keeps page hashes without retaining opaque tokens', async mode => {
  let calls = 0
  const jira = async () => {
    calls++
    if (mode === 'error' && calls === 2) throw Object.assign(new Error('remote failure'), { status: 503 })
    return { issues: [{ id: `${calls}`, key: `SYN-${calls}`, fields: { labels: ['ai-discovered'], created: '2026-10-20T00:00:00Z' } }],
      ...(mode === 'terminal' && calls === 2 ? {} : { nextPageToken: 'opaque-private-value' }) }
  }
  const result = await captureHistory(input('ai-labels'), { fixtureRoot: root(), readers: { jira } })
  expect(result.sources[0].read).toBe(mode === 'terminal' ? 'complete' : 'partial')
  expect(result.sources[0].pages).toHaveLength(mode === 'error' ? 1 : 2)
  expect(result.sources[0].observations).toHaveLength(mode === 'error' ? 1 : 2)
  expect(JSON.stringify(result)).not.toContain('opaque-private-value')
})
test('truncated verification comments and absent event time remain keyed gaps', async () => {
  const jira = async () => ({ issues: [
    { id: '1', key: 'SYN-1', fields: { labels: ['ai-verify-pass'], comment: { total: 2, comments: [] } } },
    { id: '2', key: 'SYN-2', fields: { labels: ['ai-verify-pass'], comment: { total: 0, comments: [] } } },
  ] })
  const result = await captureHistory(input('ai-verify-pass'), { fixtureRoot: root(), readers: { jira } })
  expect(result.sources[0].observations).toEqual([])
  expect(result.sources[0].gaps).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: 'SYN-1', code: 'comments-truncated' }),
    expect.objectContaining({ key: 'SYN-2', code: 'missing-event-time' }),
  ]))
})
test.each(['empty', 'cap', 'short', 'incomplete', 'detail'])('GitHub %s is classified without invented merge timestamps', async mode => {
  const github = Object.assign(async ({ page }) => ({ items: mode === 'empty' || page > 1 ? [] : [pr(1)],
    total_count: mode === 'cap' ? 1001 : mode === 'short' ? 2 : mode === 'empty' ? 0 : 1,
    incomplete_results: mode === 'incomplete' }), { pullDetail: mode === 'detail' ? async () => { throw new Error('missing') } : detail })
  const result = await captureHistory(input('automation-prs'), { fixtureRoot: root(), readers: { github } })
  expect(result.sources[0].historicalCoverage).toBe('partial')
  expect(result.sources[0].read).toBe(['cap', 'short', 'incomplete', 'detail'].includes(mode) ? 'partial' : 'complete')
  expect(result.sources[0].observations).toHaveLength(['empty', 'detail'].includes(mode) ? 0 : 1)
})

test('source receipt names required and present fields without retaining unrestricted diagnostics', async () => {
  const qaPlans = async () => ({ status: 'complete', runs: [], skipped: [{
    sourcePath: 'BCIN-1/runs/run-a/test-results.md', error: 'Customer Jane private body excerpt',
  }] })
  const result = await captureHistory(input('qa-plans'), { fixtureRoot: root(), readers: { qaPlans } })
  expect(result.sources[0]).toMatchObject({ requiredFields: ['startedAt', 'summary.tc'], presentFields: [] })
  expect(result.sources[0].gaps).toContainEqual(expect.objectContaining({ code: 'run-malformed',
    sourcePath: 'BCIN-1/runs/run-a/test-results.md', action: expect.any(String) }))
  expect(JSON.stringify(result)).not.toContain('Customer Jane')
})
