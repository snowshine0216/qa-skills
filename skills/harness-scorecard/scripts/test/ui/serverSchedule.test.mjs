// GET / POST /api/schedule (SPEC-scheduler "Owner change 2026-11-19"): the scorecard reads and
// changes the automation-review schedule through the automation-review CLI (one writer). The CLI
// runner is injected here; scheduleCli.test.mjs runs the real CLI.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request as httpRequest } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { startServer } from '../../lib/ui/server.mjs'

const statusBody = (profile, settings = { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }) => ({
  apiVersion: 'automation-review/v1', exitCode: 0, command: 'schedule status', profile, timeZone: 'Asia/Shanghai', settings, settingsFrom: 'default',
  trigger: 'grok-bot', lastFire: profile === 'reporteditor' ? { at: '2026-11-19T07:00:01Z', source: 'fires', trigger: 'grok-bot', state: 'skipped', reason: 'not-due', session: null, runId: null } : null,
  program: '/h/scheduled.sh', programExists: false, nextSlot: '2026-11-20T05:30:00Z',
  scheduleLog: { path: '/r/l', lines: [], invalid: 0 },
})

// A fake CLI: status echoes the settings last set; set records the argv and answers like the CLI.
const fakeCli = () => {
  const calls = []
  const stored = {}
  const run = async (argv) => {
    calls.push(argv)
    const profile = argv[argv.indexOf('--profile') + 1]
    if (argv[0] === 'status') return { ok: true, body: statusBody(profile, stored[profile]) }
    const days = argv.includes('--days') ? argv[argv.indexOf('--days') + 1].split(',') : ['mon', 'wed', 'fri']
    stored[profile] = { enabled: argv.includes('--enable'), days, at: argv[argv.indexOf('--at') + 1] }
    return { ok: true, body: { exitCode: 0, command: 'schedule set', profile, settings: stored[profile], line: { profile, ...stored[profile], changedAt: '2026-11-19T00:00:00Z', by: 'scorecard' } } }
  }
  return { calls, run }
}

const call = (port, { host = `127.0.0.1:${port}`, path = '/api/schedule', method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = httpRequest({ host: '127.0.0.1', port, path, method, headers: { host, ...headers } }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }))
  })
  req.on('error', reject)
  req.end(body === undefined ? undefined : JSON.stringify(body))
})

const WRITE = { 'x-scorecard': '1', 'content-type': 'application/json' }
const valid = { profile: 'afternoon', enabled: true, days: ['tue', 'thu'], at: '14:00' }

describe.each([false, true])('/api/schedule (public: %s)', (isPublic) => {
  let main, server, cli

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-ui-schedule-'))
    server = await startServer({
      paths: dataPaths(main), port: 0, public: isPublic, asOf: () => '2026-11-19',
      schedule: { run: (argv) => cli.run(argv), listProfiles: () => ['afternoon', 'reporteditor'] },
    })
  })
  beforeEach(() => { cli = fakeCli() })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('GET → one row per profile from `schedule status`', async () => {
    const out = await call(server.port)
    expect(out.status).toBe(200)
    expect(out.body.map((r) => [r.profile, r.trigger, r.lastFire?.at ?? null, r.scheduledShPresent, r.nextSlot])).toEqual([
      ['afternoon', 'grok-bot', null, false, '2026-11-20T05:30:00Z'], ['reporteditor', 'grok-bot', '2026-11-19T07:00:01Z', false, '2026-11-20T05:30:00Z'],
    ])
    expect(out.body.some((r) => 'installed' in r || 'loaded' in r)).toBe(false)
    expect(out.body[0]).toMatchObject({ settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }, lastLines: [] })
    expect(cli.calls).toEqual([['status', '--profile', 'afternoon'], ['status', '--profile', 'reporteditor']])
  })

  it('POST from this machine → `schedule set ... --by scorecard`, then the new status', async () => {
    const out = await call(server.port, { method: 'POST', headers: WRITE, body: valid })
    expect(out.status).toBe(200)
    expect(out.body).toMatchObject({ status: { profile: 'afternoon', settings: { enabled: true, days: ['tue', 'thu'], at: '14:00' } }, line: { by: 'scorecard' } })
    expect(out.body).not.toHaveProperty('reloaded')
    expect(cli.calls).toEqual([
      ['set', '--profile', 'afternoon', '--enable', '--at', '14:00', '--days', 'tue,thu', '--by', 'scorecard'],
      ['status', '--profile', 'afternoon'],
    ])
  })

  it('invalid settings → 400 with the validator error, nothing run', async () => {
    const out = await call(server.port, { method: 'POST', headers: WRITE, body: { ...valid, at: '9am' } })
    expect(out).toEqual({ status: 400, body: { error: 'INVALID_SETTINGS', errors: ['at: must be HH:MM'] } })
    expect((await call(server.port, { method: 'POST', headers: WRITE })).body).toEqual({ error: 'INVALID_JSON' })
    expect(cli.calls).toEqual([])
  })

  it('an unknown profile → 404, nothing run', async () => {
    expect(await call(server.port, { method: 'POST', headers: WRITE, body: { ...valid, profile: 'nope' } })).toEqual({ status: 404, body: { error: 'UNKNOWN_PROFILE' } })
    expect(cli.calls).toEqual([])
  })

  it('no page marker or a foreign Origin → refused (same guard as Refresh)', async () => {
    expect((await call(server.port, { method: 'POST', headers: { 'content-type': 'application/json' }, body: valid })).status).toBe(403)
    expect((await call(server.port, { method: 'POST', headers: { ...WRITE, origin: 'http://evil.example' }, body: valid })).body).toEqual({ error: 'FORBIDDEN_SCHEDULE' })
    expect(cli.calls).toEqual([])
  })

  it('PUT → 405', async () => {
    expect((await call(server.port, { method: 'PUT', headers: WRITE, body: valid })).status).toBe(405)
  })
})

describe('/api/schedule under serve --public, through a LAN Host', () => {
  let main, server, cli

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-ui-schedule-lan-'))
    cli = fakeCli()
    server = await startServer({ paths: dataPaths(main), port: 0, public: true, schedule: { run: cli.run, listProfiles: () => ['afternoon'] } })
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('reads, but a change is READ_ONLY and runs nothing', async () => {
    const host = `scorecard.lan:${server.port}`
    expect((await call(server.port, { host })).status).toBe(200)
    expect(await call(server.port, { host, method: 'POST', headers: WRITE, body: valid })).toEqual({ status: 403, body: { error: 'READ_ONLY' } })
    expect(cli.calls).toEqual([['status', '--profile', 'afternoon']])
  })
})

describe('/api/schedule when the CLI fails', () => {
  let main, server

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-ui-schedule-fail-'))
    const run = async (argv) => (argv[0] === 'status'
      ? { ok: true, body: { exitCode: 1, command: 'schedule', error: 'INVALID_SCHEDULE_SETTINGS', errors: ['L1: bad'] } }
      : { ok: false, error: 'SCHEDULE_CLI_TIMEOUT' })
    server = await startServer({ paths: dataPaths(main), port: 0, schedule: { run, listProfiles: () => ['afternoon'] } })
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('GET shows the error on the row; POST answers 502 with the runner error', async () => {
    expect((await call(server.port)).body).toEqual([{ profile: 'afternoon', error: 'INVALID_SCHEDULE_SETTINGS', errors: ['L1: bad'] }])
    expect(await call(server.port, { method: 'POST', headers: WRITE, body: valid })).toEqual({ status: 502, body: { error: 'SCHEDULE_CLI_TIMEOUT' } })
  })
})
