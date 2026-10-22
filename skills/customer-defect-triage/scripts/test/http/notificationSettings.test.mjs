import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNotificationSettingsStore } from '../../lib/notification/reminder/settingsStore.mjs'
import { createTriageServer } from '../../lib/http/server.mjs'
import { trackingReader } from './fixtures.mjs'

const roots = []
const servers = []
const start = async (outputDir, now) => {
  const server = createTriageServer({ ...trackingReader(), outputDir, now })
  servers.push(server)
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  return `http://127.0.0.1:${server.address().port}`
}

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))))
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('notification settings HTTP contract', () => {
  it('rejects malformed JSON without changing settings and remains usable', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'triage-settings-http-'))
    roots.push(outputDir)
    const base = await start(outputDir, () => '2026-10-21T00:00:00.000Z')
    const headers = { 'content-type': 'application/json', origin: base }
    const malformed = await fetch(`${base}/api/notification-settings`, {
      method: 'PUT', headers, body: '{broken', signal: AbortSignal.timeout(1000),
    })
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toEqual({ error: 'invalid_json' })

    const unchanged = await fetch(`${base}/api/notification-settings`).then((response) => response.json())
    expect(unchanged).toMatchObject({ revision: 0, noProgressEnabled: true, humanReviewEnabled: true })

    const empty = await fetch(`${base}/api/notification-settings`, { method: 'PUT', headers, body: '' })
    expect(empty.status).toBe(400)
    expect(await empty.json()).toEqual({ error: 'invalid_notification_settings' })

    const valid = await fetch(`${base}/api/notification-settings`, {
      method: 'PUT', headers, body: JSON.stringify({ expectedRevision: 0, noProgressEnabled: false }),
    })
    expect(valid.status).toBe(200)
    expect(await valid.json()).toMatchObject({ revision: 1, noProgressEnabled: false, humanReviewEnabled: true })
  })

  it.each(['2026-10-26T01:00:00.001Z', '2027-01-04T01:00:00.000Z'])(
    'reads fixed pre-anchor defaults despite wall time %s, saves OFF, and rejects a stale revision', async (wall) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(wall))
    const outputDir = await mkdtemp(join(tmpdir(), 'triage-settings-http-'))
    roots.push(outputDir)
    const base = await start(outputDir, () => '2026-10-21T00:00:00.000Z')
    const first = await fetch(`${base}/api/notification-settings`).then((response) => response.json())
    expect(first).toMatchObject({ noProgressEnabled: true, revision: 0, nextReminderAt: '2026-10-26T01:00:00.000Z' })
    const headers = { 'content-type': 'application/json', origin: base }
    const saved = await fetch(`${base}/api/notification-settings`, { method: 'PUT', headers,
      body: JSON.stringify({ expectedRevision: first.revision, noProgressEnabled: false }) })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toMatchObject({ noProgressEnabled: false, revision: 1 })
    const stale = await fetch(`${base}/api/notification-settings`, { method: 'PUT', headers,
      body: JSON.stringify({ expectedRevision: first.revision, noProgressEnabled: true }) })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toMatchObject({ error: 'stale_revision', current: { noProgressEnabled: false } })
    expect(await createNotificationSettingsStore({ outputDir }).read()).toMatchObject({ noProgressEnabled: false })
  })

  it('rejects cross-origin and unknown-field updates', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'triage-settings-http-'))
    roots.push(outputDir)
    const base = await start(outputDir, () => '2026-10-21T00:00:00.000Z')
    const crossOrigin = await fetch(`${base}/api/notification-settings`, { method: 'PUT',
      headers: { 'content-type': 'application/json', origin: 'https://evil.test' },
      body: JSON.stringify({ expectedRevision: 0, noProgressEnabled: false }) })
    const unknown = await fetch(`${base}/api/notification-settings`, { method: 'PUT',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ expectedRevision: 0, noProgressEnabled: false, unknownSetting: false }) })
    expect(crossOrigin.status).toBe(403)
    expect(unknown.status).toBe(400)
  })
})

it('persists server-timed re-enable barriers across restart and preserves an already-ON update', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'triage-settings-http-'))
  roots.push(outputDir)
  let now = '2026-11-09T02:00:00.000Z'
  const base = await start(outputDir, () => now)
  const update = async (expectedRevision, noProgressEnabled) => fetch(`${base}/api/notification-settings`, {
    method: 'PUT', headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify({ expectedRevision, noProgressEnabled }),
  }).then((response) => response.json())
  await update(0, false)
  const enabled = await update(1, true)
  expect(enabled.notBefore).toEqual({ noProgressEnabled: '2026-11-23T01:00:00.000Z' })
  expect(enabled.nextReminderAt).toBe('2026-11-23T01:00:00.000Z')
  now = '2026-11-23T02:00:00.000Z'
  expect((await update(2, true)).notBefore).toEqual(enabled.notBefore)
  expect((await createNotificationSettingsStore({ outputDir }).read()).notBefore).toEqual(enabled.notBefore)
})

it('rejects client timing and nonboolean values and reports corrupt storage as unavailable', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'triage-settings-http-'))
  roots.push(outputDir)
  const base = await start(outputDir, () => '2026-11-09T02:00:00.000Z')
  for (const extra of [{ noProgressEnabled: 'false' }, { now: '2026-10-01T00:00:00.000Z' }, { notBefore: {} }]) {
    const result = await fetch(`${base}/api/notification-settings`, { method: 'PUT',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ expectedRevision: 0, noProgressEnabled: true, ...extra }),
    })
    expect(result.status).toBe(400)
  }
  const { mkdir, writeFile } = await import('node:fs/promises')
  await mkdir(join(outputDir, 'runtime/notification-settings'), { recursive: true })
  await writeFile(join(outputDir, 'runtime/notification-settings/v1.json'), '{broken')
  expect((await fetch(`${base}/api/notification-settings`)).status).toBe(503)
})

it('passes the controlled service clock through the actual serve adapter', async () => {
  const { runTriageServe } = await import('../../lib/http/serve.mjs')
  const outputDir = await mkdtemp(join(tmpdir(), 'triage-settings-serve-'))
  roots.push(outputDir)
  const result = await runTriageServe({ args: ['--port', '0', '--output-dir', outputDir], runtime: {
    readProjection: trackingReader().readProjection, now: () => '2027-01-04T01:00:00.000Z',
  } })
  servers.push(result.server)
  const base = `http://127.0.0.1:${result.bind.port}`
  expect(await fetch(`${base}/api/notification-settings`).then((response) => response.json())).toMatchObject({
    nextReminderAt: '2027-01-18T01:00:00.000Z', noProgressEnabled: true,
  })
})

it('saves human review independently with shared CAS, invalid values and service-timed re-enable', async () => {
  const outputDir = await mkdtemp(join(tmpdir(), 'triage-settings-human-'))
  roots.push(outputDir)
  const base = await start(outputDir, () => '2026-11-09T02:00:00.000Z')
  const update = (body) => fetch(`${base}/api/notification-settings`, { method: 'PUT',
    headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify(body) })
  expect((await update({ expectedRevision: 0, humanReviewEnabled: 'false' })).status).toBe(400)
  const first = await update({ expectedRevision: 0, humanReviewEnabled: false })
  expect(await first.json()).toMatchObject({ revision: 1, humanReviewEnabled: false, noProgressEnabled: true })
  const stale = await update({ expectedRevision: 0, noProgressEnabled: false })
  expect(stale.status).toBe(409)
  expect(await stale.json()).toMatchObject({ current: { noProgressEnabled: true, humanReviewEnabled: false } })
  const second = await update({ expectedRevision: 1, noProgressEnabled: false })
  expect(await second.json()).toMatchObject({ revision: 2, noProgressEnabled: false, humanReviewEnabled: false })
  const enabled = await update({ expectedRevision: 2, humanReviewEnabled: true })
  expect(await enabled.json()).toMatchObject({ revision: 3, noProgressEnabled: false, humanReviewEnabled: true,
    notBefore: { humanReviewEnabled: '2026-11-23T01:00:00.000Z' } })
  const secondClient = await start(outputDir, () => '2026-11-09T02:00:00.000Z')
  expect(await fetch(`${secondClient}/api/notification-settings`).then((response) => response.json())).toMatchObject({
    revision: 3, noProgressEnabled: false, humanReviewEnabled: true,
  })
})
