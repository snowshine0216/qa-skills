// GET /api/refresh/progress (plan D4): the collect snapshot the page polls while a refresh runs.
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { startServer } from '../../lib/ui/server.mjs'
import { processStartOf } from '../../lib/collector/processStart.mjs'

const DEAD_PID = 2 ** 22 + 12345 // above macOS / Linux pid_max: never a live process

describe('GET /api/refresh/progress', () => {
  let main, paths, server, base
  const get = async () => { const res = await fetch(`${base}/api/refresh/progress`); return { status: res.status, body: await res.json() } }
  const writeSnapshot = (body) => writeFileSync(join(paths.dir, 'collect-progress.json'), JSON.stringify(body))

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-progress-route-'))
    paths = dataPaths(main)
    mkdirSync(paths.dir, { recursive: true })
    server = await startServer({ paths, port: 0, collect: async () => ({ exitCode: 0 }) })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('answers state idle before any collect', async () => {
    expect(await get()).toEqual({ status: 200, body: { state: 'idle' } })
  })

  it('returns a running snapshot of a live collect as it is', async () => {
    writeSnapshot({ state: 'running', pid: process.pid, startedAt: 'a', updatedAt: 'b', sources: ['github'], current: { source: 'github', index: 1, step: 'defect-search', done: 25, total: 100 }, completed: [] })
    expect((await get()).body).toMatchObject({ state: 'running', current: { step: 'defect-search', done: 25, total: 100 } })
  })

  it('marks a running snapshot as stale when its pid now belongs to another process (start time differs)', async () => {
    writeSnapshot({ state: 'running', pid: process.pid, processStart: 'Mon Jan  1 00:00:00 2001', startedAt: 'a', updatedAt: 'b', sources: [], current: null, completed: [] })
    expect((await get()).body).toMatchObject({ state: 'stale' })
  })

  it('keeps a running snapshot whose pid and start time both match', async () => {
    writeSnapshot({ state: 'running', pid: process.pid, processStart: await processStartOf(process.pid), startedAt: 'a', updatedAt: 'b', sources: [], current: null, completed: [] })
    expect((await get()).body).toMatchObject({ state: 'running' })
  })

  it('marks a running snapshot whose process is gone as stale', async () => {
    writeSnapshot({ state: 'running', pid: DEAD_PID, startedAt: 'a', updatedAt: 'b', sources: [], current: null, completed: [] })
    expect((await get()).body).toMatchObject({ state: 'stale' })
  })

  it('returns a finished snapshot unchanged and refuses writes', async () => {
    writeSnapshot({ state: 'done', pid: DEAD_PID, seconds: 12, completed: [{ source: 'jira', seconds: 12 }] })
    expect((await get()).body).toMatchObject({ state: 'done', seconds: 12 })
    expect((await fetch(`${base}/api/refresh/progress`, { method: 'POST', headers: { 'x-scorecard': '1' } })).status).toBe(405)
  })

  it('treats an unreadable snapshot as idle', async () => {
    writeFileSync(join(paths.dir, 'collect-progress.json'), '{not json')
    expect((await get()).body).toEqual({ state: 'idle' })
  })
})
