import { it, expect } from 'vitest'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { daily } from '../../lib/daily/run.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { space, request, render } from '../daily/fixtures/space.mjs'
import { dailyProcess } from '../daily/fixtures/cli.mjs'
import { emptyStore } from '../daily/fixtures/binding.mjs'
it('real daily CLI appends both immutable sources, second run retains first, replay rebuilds without recollecting', () => {
  const s = space()
  try {
    const first = dailyProcess(s, request()).result
    expect(first.reviewIndex.status).toBe('indexed')
    const saved = readFileSync(first.paths.reportPath)
    const next = dailyProcess(s, request({ runId: 'next', now: '2026-10-26T17:56:20+08:00' })).result
    expect(queryIndex(next.reviewIndex).sources).toHaveLength(4)
    rmSync(next.reviewIndex.dbPath)
    const replay = dailyProcess(s, request(), { schema: 'MUST_NOT_RECOLLECT' }).result
    expect(replay.replay).toBe(true)
    expect(queryIndex(replay.reviewIndex).sources).toHaveLength(4)
    expect(readFileSync(first.paths.reportPath)).toEqual(saved)
    expect(first.reviewIndex.dbPath.startsWith(join(s.root, 'store/daily-output/'))).toBe(true)
  } finally { s.cleanup() }
})
it('completed immutable package survives index failure and replay repairs the pending index', async () => {
  const s = space()
  try {
    const deps = { store: emptyStore(s), fixtureRoot: join(s.root, 'store'), readers: () => ({}), render,
      reviewIndexFault: () => { throw new Error('INDEX_INTERRUPTED') } }
    const first = await daily(request(), deps)
    expect(first.reviewIndex).toMatchObject({ status: 'pending', code: 'INDEX_INTERRUPTED' })
    const saved = readFileSync(first.paths.zipPath)
    const replay = await daily(request(), { ...deps, readers: () => { throw new Error('MUST_NOT_RECOLLECT') }, reviewIndexFault: undefined })
    expect(replay.reviewIndex.status).toBe('indexed')
    expect(readFileSync(first.paths.zipPath)).toEqual(saved)
  } finally { s.cleanup() }
})
