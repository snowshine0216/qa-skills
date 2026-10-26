import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureHistory, readHistoryWindow } from '../../lib/history/index.mjs'
const request = overrides => ({ captureId: 'prime', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'automation-prs' }], ...overrides })
const github = id => Object.assign(async () => ({ items: [{ id, number: 1 }], total_count: 1 }),
  { pullDetail: async () => ({ merged_at: '2026-10-20T00:00:00Z' }) })
test('one immutable conflict leaves completed sources consumable and excludes conflicting facts', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-conflict-')))
  try {
    await captureHistory(request(), { fixtureRoot: root, readers: { github: github('1') } })
    const registry = join(root, 'facts'), accepted = readdirSync(registry).map(name => [name, readFileSync(join(registry, name), 'utf8')])
    let plans = 0
    const result = await captureHistory(request({ captureId: 'mixed', sources: [
      { sourceId: 'ai-labels' }, { sourceId: 'automation-prs' }, { sourceId: 'qa-plans' },
    ] }), { fixtureRoot: root, readers: { github: github('2'),
      jira: async () => ({ issues: [{ id: '3', key: 'SYN-3', fields: { labels: ['ai-discovered'], created: '2026-10-20T00:00:00Z' } }] }),
      qaPlans: async () => { plans++; return { status: 'complete', runs: [], skipped: [] } },
    } })
    expect(result.exitCode).toBe(3)
    expect(result.sources.map(source => source.read)).toEqual(['complete', 'failed', 'complete'])
    expect(result.sources[1].gaps).toContainEqual(expect.objectContaining({ code: 'source-conflict', key: 'web-dossier#1' }))
    expect(result.sources[1].observations).toEqual([])
    expect(result.sources[1].evidence).toHaveLength(2)
    expect(plans).toBe(1)
    const projected = readHistoryWindow({ captures: [result.capturePath], window: result.window, knowledgeCutoff: '2099-01-01T00:00:00Z' })
    expect(projected.observations.map(fact => fact.payload.key)).toEqual(['SYN-3'])
    expect(projected.coverage.find(source => source.sourceId === 'automation-prs')).toMatchObject({ state: 'unavailable', readStates: ['failed'] })
    for (const [name, bytes] of accepted) expect(readFileSync(join(registry, name), 'utf8')).toBe(bytes)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('tampered immutable registry payload fails integrity rather than becoming an ordinary source conflict', async () => {
  const { writeFileSync } = await import('node:fs')
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-conflict-integrity-')))
  try {
    await captureHistory(request(), { fixtureRoot: root, readers: { github: github('1') } })
    const directory = join(root, 'facts'), path = join(directory, readdirSync(directory)[0])
    const fact = JSON.parse(readFileSync(path))
    writeFileSync(path, JSON.stringify({ ...fact, hash: 'altered' }))
    await expect(captureHistory(request({ captureId: 'after-corruption' }), { fixtureRoot: root,
      readers: { github: github('2') } })).rejects.toThrow('INTEGRITY_FAILURE')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
