// One bad BI issue must not block the hour: it is reported by key and the
// other issues are still ingested and notified. Only an all-bad hour degrades,
// and then hour_refresh_incomplete names every failing key.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { deliverIssueHealthAlert } from '../../lib/deploy/issueHealth.mjs'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { readBiSnapshot } from '../../lib/biIntake/store.mjs'
import { bundle, fields, harness } from './fixtures.mjs'
import { BI_ISSUE_ALERT_AFTER_HOURS, BI_TRANSPORT_FAILURE_MAX_KEYS } from '../../lib/biIntake/issueFailures.mjs'

const dropCustomers = (issue) => ({ ...issue, fields: Object.fromEntries(Object.entries(issue.fields)
  .filter(([name]) => name !== fields.affectedCustomers.fieldId)) })
const breakKeys = (reads, bad) => ({ ...reads, getIssue: async (config, key) => {
  const issue = await reads.getIssue(config, key)
  return bad.includes(key) ? dropCustomers(issue) : issue
} })
const rowKeys = (projection) => projection.rows.map((row) => row.issueKey ?? row.key).filter((key) => /^BI-/.test(key)).sort()

it('ingests and notifies the good issues and reports the bad one by key', async () => {
  const good = await harness([bundle('BI-1'), bundle('BI-2', { components: [] })])
  const h = await harness([bundle('BI-1'), bundle('BI-2', { components: [] }), bundle('BI-3')])
  try {
    const baseline = await refreshHour(good.options)
    const result = await refreshHour({ ...h.options, jiraReads: breakKeys(h.options.jiraReads, ['BI-3']) })
    expect(result.projection.health.status).not.toBe('degraded')
    expect(rowKeys(result.projection)).toEqual(rowKeys(baseline.projection))
    expect(rowKeys(result.projection)).not.toContain('BI-3')
    expect(h.posted.length).toBe(good.posted.length)
    expect(h.posted.length).toBeGreaterThan(0)
    expect(result.failure).toMatchObject({ code: 'bi_issue_ingest_incomplete', issueKeys: ['BI-3'] })
    expect(result.failure.issues[0]).toMatchObject({ issueKey: 'BI-3', code: 'bi_issue_ingest_failed' })
    const snapshot = await readBiSnapshot(join(h.outputDir, 'bi-intake'))
    expect(snapshot.issueFailures.map((f) => f.issueKey)).toEqual(['BI-3'])
    expect(snapshot.trackedKeys).toContain('BI-3')
  } finally {
    await rm(good.outputDir, { recursive: true, force: true })
    await rm(h.outputDir, { recursive: true, force: true })
  }
})

it('degrades an all-bad hour with hour_refresh_incomplete naming every key', async () => {
  const h = await harness([bundle('BI-1'), bundle('BI-2', { components: [] })])
  try {
    const result = await refreshHour({ ...h.options, jiraReads: breakKeys(h.options.jiraReads, ['BI-1', 'BI-2']) })
    expect(result.projection.health).toMatchObject({ status: 'degraded', reason: 'hour_refresh_incomplete', issueKeys: ['BI-1', 'BI-2'] })
    expect(result.failure).toMatchObject({ code: 'hour_refresh_incomplete', issueKeys: ['BI-1', 'BI-2'] })
    expect(result.failure.issues.map((f) => f.issueKey).sort()).toEqual(['BI-1', 'BI-2'])
    expect(h.posted).toEqual([])
    expect(await readBiSnapshot(join(h.outputDir, 'bi-intake'))).toBeNull()
  } finally {
    await rm(h.outputDir, { recursive: true, force: true })
  }
})

const hourAt = (n) => ({ runId: `run-2026-10-10T${String(3 + n).padStart(2, '0')}`, now: `2026-10-10T${String(3 + n).padStart(2, '0')}:00:00.000Z` })
const keysOf = (n) => Array.from({ length: n }, (_, i) => `BI-${i + 1}`)
const bundlesOf = (n) => keysOf(n).map((key) => bundle(key))
const failWith = (reads, bad, makeError) => ({ ...reads, getIssue: async (config, key) => {
  if (bad.includes(key)) throw makeError()
  return reads.getIssue(config, key)
} })
const httpError = (status) => () => Object.assign(new Error(`fixture HTTP ${status}`), { status })
const codeError = (code) => () => Object.assign(new Error(`fixture ${code}`), { code })
const rowOf = (projection, key) => projection.rows.find((row) => (row.issueKey ?? row.key) === key)
const alertPosts = (posted) => posted.filter((card) => JSON.stringify(card).includes('BI intake:'))
const cleanup = (h) => rm(h.outputDir, { recursive: true, force: true })

it('marks a kept record stale, retries it each hour, alerts after N hours, and clears it on success', async () => {
  const h = await harness(bundlesOf(3))
  try {
    await refreshHour(h.options)
    const bad = breakKeys(h.options.jiraReads, ['BI-3'])
    let hour
    for (let n = 1; n <= BI_ISSUE_ALERT_AFTER_HOURS; n += 1) {
      const hydratedBefore = h.hydrated.length
      hour = await refreshHour({ ...h.options, ...hourAt(n), jiraReads: bad })
      expect(h.hydrated.slice(hydratedBefore)).toContain('BI-3') // retried every hour
      expect(hour.result.status).toBe('partial')
      expect(hour.projection.health).toMatchObject({ status: 'partial', reason: 'bi_issue_ingest_incomplete', issueKeys: ['BI-3'] })
      expect(rowOf(hour.projection, 'BI-3')).toMatchObject({ stale: true, staleSince: hourAt(1).now })
      expect(hour.failure.issues[0]).toMatchObject({ issueKey: 'BI-3', consecutiveHours: n, firstFailedAt: hourAt(1).now })
      expect(alertPosts(h.posted)).toHaveLength(n === BI_ISSUE_ALERT_AFTER_HOURS ? 1 : 0)
    }
    expect(hour.notification.healthAlert).toMatchObject({ keys: ['BI-3'], sent: true })
    const healed = await refreshHour({ ...h.options, ...hourAt(BI_ISSUE_ALERT_AFTER_HOURS + 1) })
    expect(healed.result.status).toBe('complete')
    expect(healed.failure).toBeUndefined()
    expect(rowOf(healed.projection, 'BI-3').stale).toBeUndefined()
    expect((await readBiSnapshot(join(h.outputDir, 'bi-intake'))).issueFailures).toBeUndefined()
  } finally { await cleanup(h) }
})

it('keeps a new failed key (no previous record) in trackedKeys', async () => {
  const h = await harness(bundlesOf(3))
  try {
    const result = await refreshHour({ ...h.options, jiraReads: breakKeys(h.options.jiraReads, ['BI-3']) })
    expect(rowOf(result.projection, 'BI-3')).toBeUndefined()
    expect(result.projection.health).toMatchObject({ status: 'partial', failedKeys: ['BI-3'], staleKeys: [] })
    expect((await readBiSnapshot(join(h.outputDir, 'bi-intake'))).trackedKeys).toContain('BI-3')
  } finally { await cleanup(h) }
})

it('still fails the whole hour when one issue needs quarantine', async () => {
  const h = await harness([bundle('BI-1'), bundle('BI-2', { project: { key: 'BI', name: 'password=fixture-secret' }, customfield_project: { value: 'EXTERNAL' } })])
  try {
    const result = await refreshHour(h.options)
    expect(result.projection.health.status).toBe('degraded')
    expect(result.failure.code).toBe('hour_refresh_incomplete')
    expect(h.posted).toEqual([])
  } finally { await cleanup(h) }
})

it.each([
  ['401', httpError(401)], ['403', httpError(403)], ['429', httpError(429)],
  ['connection refused', codeError('ECONNREFUSED')], ['DNS', codeError('ENOTFOUND')],
  ['TLS', codeError('UNABLE_TO_VERIFY_LEAF_SIGNATURE')],
])('fails the whole hour on a fatal transport error (%s) for one key', async (_label, makeError) => {
  const h = await harness(bundlesOf(5))
  try {
    const result = await refreshHour({ ...h.options, jiraReads: failWith(h.options.jiraReads, ['BI-2'], makeError) })
    expect(result.projection.health).toMatchObject({ status: 'degraded', reason: 'hour_refresh_incomplete' })
    expect(result.failure.issueKeys).toEqual(['BI-2'])
    expect(h.posted).toEqual([])
  } finally { await cleanup(h) }
})

it.each([['503', httpError(503)], ['timeout', codeError('ETIMEDOUT')]])(
  'isolates a %s on one key: the rest are notified, the key is reported, kept stale and tracked', async (_label, makeError) => {
    const h = await harness(bundlesOf(5))
    try {
      await refreshHour(h.options)
      const result = await refreshHour({ ...h.options, ...hourAt(1), jiraReads: failWith(h.options.jiraReads, ['BI-2'], makeError) })
      expect(result.result.status).toBe('partial')
      expect(result.failure).toMatchObject({ code: 'bi_issue_ingest_incomplete', issueKeys: ['BI-2'] })
      expect(result.failure.issues[0].code).toBe('bi_issue_transport_failed')
      expect(rowOf(result.projection, 'BI-2')).toMatchObject({ stale: true })
      expect(rowOf(result.projection, 'BI-1')).toBeDefined()
      expect((await readBiSnapshot(join(h.outputDir, 'bi-intake'))).trackedKeys).toContain('BI-2')
    } finally { await cleanup(h) }
  })

it.each([
  ['more than 20% of keys', 5, ['BI-1', 'BI-2']],
  [`more than ${BI_TRANSPORT_FAILURE_MAX_KEYS} keys`, 20, ['BI-1', 'BI-2', 'BI-3', 'BI-4']],
])('fails the whole hour when isolatable transport failures exceed the budget (%s)', async (_label, count, bad) => {
  const h = await harness(bundlesOf(count))
  try {
    const result = await refreshHour({ ...h.options, jiraReads: failWith(h.options.jiraReads, bad, httpError(503)) })
    expect(result.projection.health).toMatchObject({ status: 'degraded', reason: 'hour_refresh_incomplete' })
    expect(result.failure.issueKeys).toEqual([...bad].sort())
  } finally { await cleanup(h) }
})

it.each([2, 3, 4])('keeps a small batch (%i keys) partial on one 503', async (count) => {
  const h = await harness(bundlesOf(count))
  try {
    const result = await refreshHour({ ...h.options, jiraReads: failWith(h.options.jiraReads, ['BI-2'], httpError(503)) })
    expect(result.result.status).toBe('partial')
    expect(result.failure.issueKeys).toEqual(['BI-2'])
  } finally { await cleanup(h) }
})

it('lists a first-time failing key with a previous record in staleKeys', async () => {
  const h = await harness(bundlesOf(3))
  try {
    await refreshHour(h.options)
    const result = await refreshHour({ ...h.options, ...hourAt(1), jiraReads: breakKeys(h.options.jiraReads, ['BI-3']) })
    expect(result.failure.issues[0].consecutiveHours).toBe(1)
    expect(result.projection.health.staleKeys).toEqual(['BI-3'])
  } finally { await cleanup(h) }
})

describe('health alert dedupe', () => {
  const at = (hours) => new Date(Date.parse('2026-10-10T00:00:00.000Z') + hours * 3600_000).toISOString()
  const failing = (hours) => [{ issueKey: 'BI-9', code: 'bi_issue_ingest_failed', message: 'x', firstFailedAt: at(0), consecutiveHours: hours }]
  const env = { TEAMS_WEBHOOK_URL: 'https://example.invalid/fixture' }
  let dir
  const deliver = (hours, post) => deliverIssueHealthAlert({ outputDir: dir, issueFailures: failing(hours), now: at(hours), env,
    clients: post ? { postAdaptiveCard: post } : {} })

  it('alerts at hour 3, not again until 24h later, then again', async () => {
    dir = await mkdtemp(join(tmpdir(), 'bi-alert-'))
    const post = vi.fn(async () => {})
    try {
      expect((await deliver(2, post)).keys).toEqual([])
      expect(await deliver(3, post)).toMatchObject({ keys: ['BI-9'], sent: true })
      for (const hours of [4, 10, 26]) expect((await deliver(hours, post)).keys).toEqual([])
      expect(await deliver(27, post)).toMatchObject({ keys: ['BI-9'], sent: true })
      expect(post).toHaveBeenCalledTimes(2)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('retries next hour when the post fails (no alertedAt recorded)', async () => {
    dir = await mkdtemp(join(tmpdir(), 'bi-alert-'))
    try {
      expect(await deliver(3, async () => { throw new Error('503 fixture') })).toMatchObject({ sent: false, error: '503 fixture' })
      const post = vi.fn(async () => {})
      expect(await deliver(4, post)).toMatchObject({ keys: ['BI-9'], sent: true })
      expect((await deliver(5, post)).keys).toEqual([])
      expect(post).toHaveBeenCalledTimes(1)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })

  it('never posts for real under a test runner without an injected client', async () => {
    dir = await mkdtemp(join(tmpdir(), 'bi-alert-'))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    try {
      expect(await deliver(3)).toMatchObject({ keys: ['BI-9'], sent: false, skipped: 'test_environment' })
      expect(fetchSpy).not.toHaveBeenCalled()
      // still due next hour: nothing was recorded
      expect((await deliver(4)).keys).toEqual(['BI-9'])
    } finally {
      fetchSpy.mockRestore()
      await rm(dir, { recursive: true, force: true })
    }
  })
})

const dropKey = (reads, keyless) => ({ ...reads, getIssue: async (config, key) => {
  const issue = await reads.getIssue(config, key)
  if (key !== keyless) return issue
  const { key: _omitted, ...rest } = issue
  return rest
} })

it('names a keyless Jira payload by its requested key (BI-101) instead of crashing the sort', async () => {
  const h = await harness([bundle('BI-100'), bundle('BI-101'), bundle('BI-102')])
  try {
    const result = await refreshHour({ ...h.options, jiraReads: dropKey(h.options.jiraReads, 'BI-101') })
    expect(result.failure).toMatchObject({ issueKeys: ['BI-101'] })
    expect(result.failure.issues[0]).toMatchObject({ issueKey: 'BI-101', code: 'bi_issue_ingest_failed' })
  } finally { await cleanup(h) }
})

it('fails a keyless-only hour and still names BI-101', async () => {
  const h = await harness([bundle('BI-101')])
  try {
    const result = await refreshHour({ ...h.options, jiraReads: dropKey(h.options.jiraReads, 'BI-101') })
    expect(result.projection.health).toMatchObject({ status: 'degraded', issueKeys: ['BI-101'] })
    expect(result.failure).toMatchObject({ code: 'hour_refresh_incomplete', issueKeys: ['BI-101'] })
  } finally { await cleanup(h) }
})

describe('sustained outage', () => {
  it('alerts at hour 3 of an all-bad streak although degraded hours write no snapshot', async () => {
    const h = await harness(bundlesOf(2))
    try {
      await refreshHour(h.options)
      const bad = breakKeys(h.options.jiraReads, ['BI-1', 'BI-2'])
      for (let n = 1; n <= 4; n += 1) {
        const hour = await refreshHour({ ...h.options, ...hourAt(n), jiraReads: bad })
        expect(hour.projection.health.status).toBe('degraded')
        expect(hour.failure.issues.map((f) => f.consecutiveHours)).toEqual([n, n])
        expect(alertPosts(h.posted)).toHaveLength(n >= BI_ISSUE_ALERT_AFTER_HOURS ? 1 : 0)
      }
      const healed = await refreshHour({ ...h.options, ...hourAt(5) })
      expect(healed.result.status).toBe('complete')
      const again = await refreshHour({ ...h.options, ...hourAt(6), jiraReads: bad })
      expect(again.failure.issues.map((f) => f.consecutiveHours)).toEqual([1, 1])
    } finally { await cleanup(h) }
  })

  it('streaks a whole-hour failure that names no issue (search down) and alerts at hour 3', async () => {
    const h = await harness(bundlesOf(2))
    try {
      await refreshHour(h.options)
      const down = { ...h.options.jiraReads, searchJqlPages: async () => { throw new Error('fixture search unavailable') } }
      for (let n = 1; n <= BI_ISSUE_ALERT_AFTER_HOURS; n += 1) {
        const hour = await refreshHour({ ...h.options, ...hourAt(n), jiraReads: down })
        expect(hour.failure.issues).toMatchObject([{ issueKey: '(whole hour)', consecutiveHours: n }])
      }
      expect(alertPosts(h.posted)).toHaveLength(1)
      expect(JSON.stringify(alertPosts(h.posted)[0])).toContain('(whole hour)')
    } finally { await cleanup(h) }
  })
})
