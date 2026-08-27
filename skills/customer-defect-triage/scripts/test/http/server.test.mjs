import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReadHandlers } from '../../lib/http/reads.mjs'
import { DEFAULT_BIND, createTriageServer } from '../../lib/http/server.mjs'
import { runTriageServe } from '../../lib/http/serve.mjs'
import { primaryWindow } from '../../lib/view/window.mjs'
import { movement } from '../view/fixtures.mjs'
import { enabledOperators, forbiddenClients, snapshot, stubAdapter, trackingReader } from './fixtures.mjs'

const opened = []
const listen = async (options) => {
  const server = await createTriageServer(options)
  opened.push(server)
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', resolveListen)
  })
  const address = server.address()
  return { server, base: `http://127.0.0.1:${address.port}` }
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((server) => new Promise((resolveClose) => server.close(resolveClose))))
})

const json = async (base, path, init) => {
  const response = await fetch(`${base}${path}`, init)
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

describe('triage HTTP server', () => {
  it('defaults to an unauthenticated 0.0.0.0:4319 bind', () => {
    expect(DEFAULT_BIND).toEqual({ host: '0.0.0.0', port: 4319 })
  })

  it('binds 0.0.0.0 and reports a discovered reachable address', async () => {
    const { readProjection } = trackingReader()
    const announced = []
    const result = await runTriageServe({
      args: ['--host', '0.0.0.0', '--port', '0'],
      runtime: {
        readProjection,
        serveOnce: true,
        announce: (line) => announced.push(line),
      },
    })
    expect(result.exitCode).toBe(0)
    expect(result.bind.host).toBe('0.0.0.0')
    expect(result.stdout).toMatch(/0\.0\.0\.0:\d+/)
    expect(result.stdout).toMatch(/reachable at http:\/\//)
    expect(result.stdout).not.toMatch(/10\.197\.104\.237|172\.20\.0\.118/)
    expect(announced.join('\n')).not.toMatch(/10\.197\.104\.237|172\.20\.0\.118/)
  })

  it('creates read handlers from a projection reader function only', () => {
    expect(createReadHandlers.length).toBe(1)
    const source = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../lib/http/reads.mjs'),
      'utf8',
    )
    expect(source).not.toMatch(/\bjira\b|\bmodel\b|\bteams\b|\bfeishu\b/i)
    expect(() => createReadHandlers(forbiddenClients())).toThrow(/projection reader/i)
  })

  it('serves projection-only GET routes without calling Jira, model, or delivery clients', async () => {
    const { readProjection, calls, payload } = trackingReader()
    const clients = forbiddenClients()
    const { base } = await listen({
      readProjection, assignmentAdapter: stubAdapter(), ...clients, port: 0,
    })
    const health = await json(base, '/health')
    const operators = await json(base, '/api/operators')
    const triage = await json(base, '/api/triage')
    const summary = await json(base, '/api/summary')
    const journal = await json(base, '/api/journal')

    expect([health, operators, triage, summary, journal].map((item) => item.response.status)).toEqual([
      200, 200, 200, 200, 200,
    ])
    expect(health.body).toMatchObject({ status: 'ok', revision: payload.revision })
    expect(operators.body.version).toBe(payload.operators.version)
    expect(operators.body.operators).toEqual(enabledOperators)
    expect(operators.body.operators.every((row) => Object.keys(row).join() === 'accountId,displayName')).toBe(true)
    expect(triage.body.view).toBe('Live triage')
    expect(summary.body.view).toBe('End-of-day summary')
    expect(journal.body.view).toBe('Audit journal')
    expect(calls.every((name) => name === 'readProjection')).toBe(true)
  })

  it('maps assignment adapter states without requiring auth', async () => {
    const adapter = stubAdapter({
      assign: async ({ issueKey, body }) => {
        if (body?.stale) return { status: 409, body: { error: 'stale_revision', issueKey } }
        if (body?.pending) return { status: 202, body: { issueKey, state: 'assignment_reconciliation_required' } }
        return { status: 200, body: { issueKey, state: 'completed', selectedAccountId: body.selectedAccountId } }
      },
    })
    const { base } = await listen({ ...trackingReader(), assignmentAdapter: adapter, port: 0 })
    const headers = { 'content-type': 'application/json' }
    const assigned = await json(base, '/api/issues/BCDA-22/assign', {
      method: 'POST', headers, body: JSON.stringify({ selectedAccountId: 'qe-1' }),
    })
    const pending = await json(base, '/api/issues/BCDA-22/assign', {
      method: 'POST', headers, body: JSON.stringify({ pending: true }),
    })
    const stale = await json(base, '/api/issues/BCDA-22/assign', {
      method: 'POST', headers, body: JSON.stringify({ stale: true }),
    })
    const repaired = await json(base, '/api/issues/BCDA-22/repair-assignment-comment', {
      method: 'POST', headers, body: JSON.stringify({ commandId: 'cmd-22' }),
    })
    expect(assigned.response.status).toBe(200)
    expect(pending.response.status).toBe(202)
    expect(stale.response.status).toBe(409)
    expect(repaired.response.status).toBe(200)
    expect(assigned.response.headers.get('www-authenticate')).toBeNull()
  })

  it('forwards triage query filters to the projection view model', async () => {
    const { base } = await listen({ ...trackingReader(), port: 0 })
    const all = await json(base, '/api/triage')
    const live = await json(base, '/api/triage?processing=live')
    const processed = await json(base, '/api/triage?processing=processed')
    expect(all.body.rows.some((row) => row.issueKey === 'BCDA-10700')).toBe(true)
    expect(live.body.rows.some((row) => row.issueKey === 'BCDA-10700')).toBe(false)
    expect(processed.body.rows.map((row) => row.issueKey)).toContain('BCDA-10700')
    expect(processed.body.rows.find((row) => row.issueKey === 'BCDA-10700').membershipLabel)
      .toBe('Not active triage')
  })

  it('forwards journal issue, eventType, operator, and time query params', async () => {
    const { base } = await listen({ ...trackingReader(), port: 0 })
    const matched = await json(base, '/api/journal?issue=BCDA-22&eventType=assignment')
    const missing = await json(base, '/api/journal?issue=BCDA-1')
    expect(matched.body.entries.map((entry) => entry.issueKey)).toEqual(['BCDA-22'])
    expect(missing.body.entries).toEqual([])
  })

  it('serves today live and dated archive summaries for the last 90 days', async () => {
    const today = primaryWindow().date
    const shift = (days) => new Date(Date.parse(`${today}T00:00:00.000Z`) + days * 86_400_000)
      .toISOString().slice(0, 10)
    const recent = shift(-1)
    const older = shift(-10)
    const tooOld = shift(-91)
    const missingDate = shift(-2)
    const complete = (date, source) => ({
      view: 'End-of-day summary', source, date, cards: {}, processingGrid: [],
    })
    const archive = {
      [today]: { view: 'End-of-day summary', source: 'archive-today', date: today },
      [recent]: complete(recent, 'archive-recent'),
      [older]: complete(older, 'archive-older'),
      [tooOld]: complete(tooOld, 'archive-old'),
    }
    const { base } = await listen({
      ...trackingReader(snapshot({ summaryArchive: archive })),
      port: 0,
    })
    const live = await json(base, '/api/summary')
    const dated = await json(base, `/api/summary?date=${recent}`)
    const listed = await json(base, '/api/summaries')
    const stale = await json(base, `/api/summary?date=${tooOld}`)
    const absent = await json(base, `/api/summary?date=${missingDate}`)

    expect(live.response.status).toBe(200)
    expect(live.body.view).toBe('End-of-day summary')
    expect(live.body.window.kind).toBe('quarter')
    expect(live.body.window.date).toBe(today)
    expect(live.body.source).toBeUndefined()
    expect(dated.response.status).toBe(200)
    expect(dated.body).toEqual(archive[recent])
    expect(listed.response.status).toBe(200)
    expect(listed.body.dates).toEqual([today, recent, older])
    expect(stale.response.status).toBe(200)
    expect(stale.body.window).toMatchObject({ kind: 'day', date: tooOld })
    expect(stale.body.source).toBeUndefined()
    expect(absent.response.status).toBe(200)
    expect(absent.body.window).toMatchObject({ kind: 'day', date: missingDate })
    const datedToday = await json(base, `/api/summary?date=${today}`)
    expect(datedToday.response.status).toBe(200)
    expect(datedToday.body.window).toMatchObject({ kind: 'day', date: today })
    expect(datedToday.body.source).toBeUndefined()
    const invalid = await json(base, '/api/summary?date=not-a-date')
    expect(invalid.response.status).toBe(404)
    expect(invalid.body).toMatchObject({ error: 'not_found' })
  })

  it('lists today and falls back to the live windowed summary when the archive misses today', async () => {
    const today = primaryWindow().date
    const { base } = await listen({
      ...trackingReader(snapshot({
        summaryArchive: {},
        movements: [
          movement(),
          movement({ commandId: 'cmd-old', at: '2020-01-01T00:00:00.000Z' }),
        ],
      })),
      port: 0,
    })
    const listed = await json(base, '/api/summaries')
    const datedToday = await json(base, `/api/summary?date=${today}`)
    const live = await json(base, '/api/summary')

    expect(listed.body.dates).toEqual([today])
    expect(datedToday.response.status).toBe(200)
    expect(datedToday.body.view).toBe('End-of-day summary')
    expect(datedToday.body.window.date).toBe(today)
    expect(datedToday.body.error).toBeUndefined()
    expect(live.body.movements.every((item) =>
      item.at >= live.body.window.start && item.at <= live.body.window.end)).toBe(true)
    expect(live.body.movements.map((item) => item.commandId)).not.toContain('cmd-old')
  })

  it('loads the latest hour projection when no reader is injected', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'cdt-serve-hour-'))
    const hourDir = join(outputDir, 'runtime', 'hours', 'run-2026-08-15T15')
    mkdirSync(hourDir, { recursive: true })
    writeFileSync(join(hourDir, 'projection.json'), `${JSON.stringify({
      revision: 'run-2026-08-15T15',
      rows: [{ issueKey: 'BCDA-1' }],
      operators: { version: 'v', operators: [] },
      health: { status: 'ok' },
    })}\n`)
    const result = await runTriageServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputDir],
      runtime: {},
    })
    opened.push(result.server)
    const triage = await json(`http://127.0.0.1:${result.bind.port}`, '/api/triage')
    expect(triage.response.status).toBe(200)
    expect(triage.body.revision).toBe('run-2026-08-15T15')
    expect(triage.body.rows.some((row) => row.issueKey === 'BCDA-1')).toBe(true)
    expect(triage.body.totalCount).toBeGreaterThan(0)
  })

  it('merges the durable assignment journal over a journal-free hour projection', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'cdt-serve-journal-'))
    const hourDir = join(outputDir, 'runtime', 'hours', 'run-2026-08-15T15')
    mkdirSync(hourDir, { recursive: true })
    writeFileSync(join(hourDir, 'projection.json'), `${JSON.stringify({
      revision: 'run-2026-08-15T15',
      rows: [{ issueKey: 'BCDA-10742' }],
      operators: { version: 'v', operators: [] },
      health: { status: 'ok' },
    })}\n`)
    const { appendAssignmentJournal } = await import('../../lib/http/assignment-journal.mjs')
    await appendAssignmentJournal(outputDir, {
      eventId: 'journal:cmd-backfill',
      issueKey: 'BCDA-10742',
      eventType: 'assignment',
      recordedOperator: { accountId: 'op-1', displayName: 'lizhu' },
      assignmentReason: 'other',
      assignmentNote: 'restored',
      at: '2026-08-17T05:11:23.796Z',
      commandId: 'cmd-backfill',
      receiptIds: [],
      proposalDecisionId: null,
      deliveryIds: [],
      recoveryCommandId: null,
    })
    const result = await runTriageServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputDir],
      runtime: {},
    })
    opened.push(result.server)
    const journal = await json(`http://127.0.0.1:${result.bind.port}`, '/api/journal')
    expect(journal.response.status).toBe(200)
    expect(journal.body.entries).toHaveLength(1)
    expect(journal.body.entries[0]).toMatchObject({
      issueKey: 'BCDA-10742',
      assignmentNote: 'restored',
    })
    expect(journal.body.entries[0].links.commandId).toBe('cmd-backfill')
  })

  it('picks up an hour projection written after listen', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'cdt-serve-late-'))
    const result = await runTriageServe({
      args: ['--host', '127.0.0.1', '--port', '0', '--output-dir', outputDir],
      runtime: {},
    })
    opened.push(result.server)
    const base = `http://127.0.0.1:${result.bind.port}`
    const empty = await json(base, '/api/triage')
    expect(empty.body.totalCount).toBe(0)
    const hourDir = join(outputDir, 'runtime', 'hours', 'run-2026-08-15T15')
    mkdirSync(hourDir, { recursive: true })
    writeFileSync(join(hourDir, 'projection.json'), `${JSON.stringify({
      revision: 'run-2026-08-15T15',
      rows: [{ issueKey: 'BCDA-2' }],
      operators: { version: 'v', operators: [] },
      health: { status: 'ok' },
    })}\n`)
    const later = await json(base, '/api/triage')
    expect(later.response.status).toBe(200)
    expect(later.body.revision).toBe('run-2026-08-15T15')
    expect(later.body.rows.some((row) => row.issueKey === 'BCDA-2')).toBe(true)
  })
})
