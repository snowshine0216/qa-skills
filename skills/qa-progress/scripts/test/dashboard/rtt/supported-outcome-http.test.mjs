import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { refinedFixture } from './fixtures/refined-normalized.mjs'
import { startServer } from '../../../lib/dashboard/server.mjs'
import { post } from '../sync/fixtures/local.mjs'

const read = async (url, path) => (await fetch(url + path)).json()
const reopen = f => JSON.parse(execFileSync(process.execPath,
  [fileURLToPath(new URL('./fixtures/proof-reopen.mjs', import.meta.url)), f.appDbPath],
  { encoding: 'utf8', timeout: NODE_TIMEOUT_MS }))
const recordPath = id => '/api/records/' + encodeURIComponent(id)
const calendarPath = '/api/calendar?start=2026-10-27&end=2026-10-27'
const close = running => new Promise(resolve => running.server.close(resolve))

it.each(['ai-verify-unknown', null])('HTTP correction, refresh, clear, reload and fresh reopen preserve authority: %s', async outcome => {
  const f = await refinedFixture()
  let running
  try {
    const original = readFileSync(join(f.root, f.complete.path))
    const source = f.normalized({ item: { outcome } })
    await f.admit([source])
    running = await startServer({ ...f, port: 0, sync: { rtt: null } })
    const path = recordPath(f.record().id)
    const initial = await read(running.url, path)
    expect(initial.eligibility.code).toBe('VERIFICATION_OUTCOME_UNSUPPORTED')
    expect((await read(running.url, calendarPath)).untimed).toEqual([])
    const mutation = { action: 'correct', expectedRevision: initial.revision,
      mutationId: 'supported-owner', value: 'ai-verify-pass', reason: 'Supported exact owner outcome' }
    const corrected = await post(running.url, path + '/corrections', mutation)
    expect(corrected.status).toBe(200)
    expect(corrected.body.eligibility.state).toBe('included')
    expect((await post(running.url, path + '/corrections', mutation)).body).toEqual(corrected.body)
    expect((await read(running.url, calendarPath)).span.rtt).toMatchObject({ denominator: 1, numerator: 1 })
    const refresh = f.normalized({ id: 'unsupported-refresh', observedAt: '2026-11-01T00:00:00Z', item: { outcome: '' } })
    await f.admit([refresh])
    const conflict = await read(running.url, path)
    expect(conflict.conflict.active).toBe(true)
    expect(conflict.effectiveValue).toBe('ai-verify-pass')
    expect((await read(running.url, calendarPath)).rtt.components.pass).toBe(1)
    const cleared = await post(running.url, path + '/corrections', { action: 'clear',
      expectedRevision: conflict.revision, mutationId: 'restore-raw', reason: 'Restore newest source' })
    expect(cleared.status).toBe(200)
    expect(cleared.body).toMatchObject({ eligibility: { code: 'VERIFICATION_OUTCOME_UNSUPPORTED' },
      eventTime: '2026-10-27T02:00:00.000Z', summary: { timed: 0, untimed: 0, excluded: 1 } })
    await close(running)
    running = await startServer({ ...f, port: 0, sync: { rtt: null } })
    expect(await read(running.url, path)).toEqual(cleared.body)
    const fresh = reopen(f)
    expect(fresh.records[0]).toEqual(cleared.body)
    expect(fresh.view.span.rtt.denominator).toBe(0)
    expect(fresh.view.untimed).toEqual([])
    expect(cleared.body.history.map(row => row.action)).toEqual(['correct', 'clear'])
    await f.admit([source, refresh])
    expect(f.record()).toEqual(cleared.body)
    expect(readFileSync(join(f.root, f.complete.path))).toEqual(original)
  } finally { if (running) await close(running); f.close() }
}, NODE_TIMEOUT_MS + 5000)
