import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureHistory } from '../../lib/history/capture.mjs'
const roots = []
const space = () => { const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-source-matrix-'))); roots.push(root); return root }
afterEach(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))
const input = sourceId => ({ captureId: 'matrix', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId }] })
const issue = id => ({ id: String(id), key: `SYN-${id}`, fields: { labels: ['ai-discovered'], created: '2026-10-20T00:00:00Z' } })
const failure = status => Object.assign(new Error('provider failure'), { status })
const cases = [
  ['Jira complete', 'ai-labels', 'complete', 1, { jira: async () => ({ issues: [issue(1)] }) }],
  ['Jira AI-close complete', 'ai-closes', 'complete', 1, { jira: async () => ({ issues: [{ ...issue(1), fields: { labels: ['ai-fix-confirmation'], resolutiondate: '2026-10-20T00:00:00Z' } }] }) }],
  ['Jira AI-verify semantic gap', 'ai-verify-pass', 'complete', 0, { jira: async () => ({ issues: [{ ...issue(1), fields: { labels: ['ai-verify-pass'], comment: { total: 2, comments: [] } } }] }) }],
  ['Jira empty', 'ai-labels', 'complete', 0, { jira: async () => ({ issues: [] }) }],
  ['Jira unavailable', 'ai-labels', 'unavailable', 0, {}],
  ['Jira denied', 'ai-labels', 'denied', 0, { jira: async () => { throw failure(403) } }],
  ['Jira failed', 'ai-labels', 'failed', 0, { jira: async () => { throw failure(503) } }],
  ['GitHub empty', 'automation-prs', 'complete', 0, { github: async () => ({ items: [], total_count: 0 }) }],
  ['GitHub missing result total', 'automation-prs', 'partial', 0, { github: async () => ({ items: [] }) }],
  ['GitHub unavailable', 'automation-prs', 'unavailable', 0, {}],
  ['GitHub denied search', 'automation-prs', 'denied', 0, { github: async () => { throw failure(401) } }],
  ['GitHub failed search', 'automation-prs', 'failed', 0, { github: async () => { throw failure(503) } }],
  ['qa-plans unconfigured', 'qa-plans', 'unavailable', 0, {}],
  ['unsupported', 'future-provider', 'unavailable', 0, {}],
]
test.each(cases)('%s acquisition status and completed replay are distinct from historical coverage', async (_, sourceId, read, count, readers) => {
  const deps = { fixtureRoot: space(), readers }
  const first = await captureHistory(input(sourceId), deps)
  expect(first.sources[0]).toMatchObject({ read, historicalCoverage: read === 'complete' ? 'partial' : read })
  expect(first.sources[0].observations).toHaveLength(count)
  if (['complete', 'unavailable'].includes(read)) {
    const forbidden = () => { throw new Error('COMPLETED_REPLAY_MUST_NOT_READ') }
    expect(await captureHistory(input(sourceId), { ...deps, clock: forbidden, readers: { jira: forbidden, github: forbidden, qaPlans: forbidden } })).toEqual(first)
  }
})
test.each(['jira-denied', 'jira-failed', 'jira-pagination', 'github-search', 'github-detail-mixed'])('%s recovers without overwriting receipt/pages or completed independent source', async mode => {
  const fixtureRoot = space(); let recovered = false, calls = 0, independent = 0
  const githubMode = mode.startsWith('github'), sourceId = githubMode ? 'automation-prs' : 'ai-labels'
  const jira = async () => {
    calls++
    if (!recovered && mode === 'jira-pagination' && calls === 1) return { issues: [issue(1)], nextPageToken: 'private' }
    if (!recovered) throw failure(mode === 'jira-denied' ? 403 : 503)
    return { issues: [issue(1), issue(2)] }
  }
  const github = Object.assign(async () => {
    calls++
    if (!recovered && mode === 'github-search') throw failure(503)
    return { items: [{ id: 1, number: 1 }, { id: 2, number: 2 }], total_count: 2 }
  }, { pullDetail: async number => {
    if (!recovered && number === 2) throw failure(503)
    return { merged_at: '2026-10-20T00:00:00Z' }
  } })
  const request = { ...input(sourceId), sources: [{ sourceId }, { sourceId: 'qa-plans' }] }
  const deps = { fixtureRoot, readers: { jira, github, qaPlans: async () => { independent++; return { status: 'complete', runs: [], skipped: [] } } } }
  const first = await captureHistory(request, deps), receipt = first.sources[0]
  expect(receipt.read).toBe(['jira-pagination', 'github-detail-mixed'].includes(mode) ? 'partial' : mode === 'jira-denied' ? 'denied' : 'failed')
  if (mode === 'github-detail-mixed') expect(receipt.observations).toHaveLength(1)
  const originals = [first.receipts[0], ...receipt.evidence].map(ref => [ref.path, readFileSync(join(first.capturePath, ref.path), 'utf8')])
  recovered = true
  const second = await captureHistory(request, deps)
  expect(second.sources[0]).toMatchObject({ read: 'complete', attempt: 2, historicalCoverage: 'partial' })
  expect(second.sources[0].observations).toHaveLength(2)
  expect(second.receipts).toHaveLength(3)
  for (const [path, bytes] of originals) expect(readFileSync(join(first.capturePath, path), 'utf8')).toBe(bytes)
  const before = calls
  expect(await captureHistory(request, deps)).toEqual(second)
  expect(calls).toBe(before)
  expect(independent).toBe(1)
})
