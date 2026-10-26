import { afterEach, expect, test } from 'vitest'
import { existsSync, mkdtempSync, realpathSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureHistory, readHistoryWindow } from '../../lib/history/index.mjs'
const roots = []
const space = () => { const path = realpathSync(mkdtempSync(join(tmpdir(), 'history-repair-'))); roots.push(path); return path }
afterEach(() => roots.forEach(path => rmSync(path, { recursive: true, force: true })))
const request = (captureId, sources = ['automation-prs']) => ({ captureId, from: '2026-10-19', until: '2026-10-26',
  timeZone: 'Asia/Shanghai', actor: 'fixture', principal: 'fixture', sources: sources.map(sourceId => ({ sourceId })) })
const pr = number => ({ id: number, number })
const github = (items, mergedAt = '2026-10-20T00:00:00Z', total = items.length) => Object.assign(
  async () => ({ items, total_count: total }), { pullDetail: async () => ({ merged_at: mergedAt }) })
const registry = root => existsSync(join(root, 'facts')) ? readdirSync(join(root, 'facts')).sort()
  .map(name => [name, readFileSync(join(root, 'facts', name), 'utf8')]) : []
const project = captures => readHistoryWindow({ captures: captures.map(capture => capture.capturePath),
  window: captures[0].window, knowledgeCutoff: '2099-01-01T00:00:00Z' })

test('changed authoritative merge time conflicts while repeats preserve one accepted PR merge', async () => {
  const root = space(), input = request('accepted')
  const accepted = await captureHistory(input, { fixtureRoot: root, readers: { github: github([pr(7)]) } })
  const bytes = registry(root)
  const repeat = await captureHistory({ ...input, captureId: 'repeat' }, { fixtureRoot: root,
    readers: { github: github([pr(7)]) } })
  expect(repeat.exitCode).toBe(0)
  expect(project([accepted, repeat]).observations).toHaveLength(1)
  const changed = await captureHistory({ ...input, captureId: 'changed' }, { fixtureRoot: root,
    readers: { github: github([pr(7)], '2026-10-21T00:00:00Z') } })
  expect(changed).toMatchObject({ exitCode: 3, error: 'SOURCE_CONFLICT' })
  expect(changed.sources[0]).toMatchObject({ read: 'failed', observations: [] })
  expect(changed.sources[0].gaps).toContainEqual(expect.objectContaining({ code: 'source-conflict', key: 'web-dossier#7' }))
  expect(registry(root)).toEqual(bytes)
  expect(project([accepted, repeat, changed]).observations).toHaveLength(1)
  expect(project([accepted, changed]).observations[0].eventAt).toBe('2026-10-20T00:00:00.000Z')
})

test('repeated full GitHub pages retain explicit pagination gap and partial read in consumers', async () => {
  const result = await captureHistory(request('repeat-page'), { fixtureRoot: space(),
    readers: { github: github(Array.from({ length: 100 }, (_, index) => pr(index + 1)), undefined, 101) } })
  expect(result.sources[0]).toMatchObject({ read: 'partial', terminalReached: false })
  expect(result.sources[0].pages.length).toBeGreaterThanOrEqual(2)
  expect(result.sources[0].gaps).toContainEqual(expect.objectContaining({ code: 'pagination-gap', page: 2 }))
  expect(project([result]).coverage[0].readStates).toEqual(['partial'])
  expect(project([result]).observations).toHaveLength(100)
})

test('distinct GitHub pages reaching the reported population retain complete read status', async () => {
  const reader = Object.assign(async ({ page }) => ({ total_count: 101, items: page === 1
    ? Array.from({ length: 100 }, (_, index) => pr(index + 1)) : [pr(101)] }),
  { pullDetail: async () => ({ merged_at: '2026-10-20T00:00:00Z' }) })
  const result = await captureHistory(request('distinct-pages'), { fixtureRoot: space(), readers: { github: reader } })
  expect(result.sources[0]).toMatchObject({ read: 'complete', terminalReached: true })
  expect(result.sources[0].pages).toHaveLength(2)
  expect(result.sources[0].gaps.map(gap => gap.code)).not.toContain('pagination-gap')
  expect(project([result]).observations).toHaveLength(101)
})

test('intra-attempt immutable conflicts are atomic and allow later independent sources to capture', async () => {
  const root = space()
  const accepted = await captureHistory(request('accepted'), { fixtureRoot: root, readers: { github: github([pr(9)]) } })
  const bytes = registry(root)
  let plans = 0
  const result = await captureHistory(request('mixed', ['automation-prs', 'qa-plans']), { fixtureRoot: root, readers: {
    github: github([pr(2), pr(1), { id: 999, number: 1 }]),
    qaPlans: async () => { plans++; return { status: 'complete', runs: [], skipped: [] } },
  } })
  expect(result).toMatchObject({ exitCode: 3, error: 'SOURCE_CONFLICT' })
  expect(result.sources.map(source => source.read)).toEqual(['failed', 'complete'])
  expect(result.sources[0]).toMatchObject({ observations: [], gaps: expect.arrayContaining([
    expect.objectContaining({ code: 'source-conflict', key: 'web-dossier#1' }),
  ]) })
  expect(plans).toBe(1)
  expect(registry(root)).toEqual(bytes)
  expect(project([result]).observations).toEqual([])
  expect(project([accepted, result]).observations).toHaveLength(1)
})
