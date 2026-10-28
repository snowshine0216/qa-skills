import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'

const roots = []
const nul = String.fromCharCode(0)
const high = String.fromCharCode(0xd800)
const replacement = String.fromCodePoint(0xfffd)
const pairedEmoji = String.fromCodePoint(0x1f9ea)
const invalidIds = [' ', '\t', `bad${nul}id`, `bad${high}id`]
const validIds = ['opaque', ' leading ', `paired:${pairedEmoji}`, `replacement:${replacement}`]
const claim = {
  stream: 'rtt', populationKey: 'rtt-authoritative-verification-events',
  read: 'complete', historicalCoverage: 'complete', gaps: [],
  window: { start: '2026-10-26T16:00:00.000Z', end: '2026-10-27T16:00:00.000Z',
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
  observedAt: '2026-10-28T00:00:00Z', knowledgeCutoff: '2026-10-28T00:00:00Z',
  proofRefs: [{ path: 'proof.json', sha256: 'a'.repeat(64) }],
}

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const source = id => ({ id, path: 'source.json', sha256: 'a'.repeat(64),
  coverage: { schema: 'qa-progress-calendar-coverage/v1', claims: [claim], diagnostics: [] } })
const project = id => projectCalendar({ records: [], sources: [source(id)],
  range: calendarRange('2026-10-27', '2026-10-27') })

it.each(invalidIds)('[1151-F3] pure malformed enclosing source ID %j cannot certify complete', id => {
  const result = project(id)
  expect(result.days[0].rtt.status).toBe('partial')
  expect(result.sources[0].qualification.claims[0]).toMatchObject({
    state: 'qualified', reason: 'SOURCE_IDENTITY_INVALID',
  })
})

it.each(validIds)('preserves valid opaque enclosing source ID %j', id => {
  const result = project(id)
  expect(result.days[0].rtt.status).toBe('complete-empty')
  expect(result.sources[0].qualification.claims[0].state).toBe('complete-interval')
})

it.each(invalidIds)('actual admission rejects malformed source ID %j before normalization', async id => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-boundary-source-id-')))
  roots.push(root)
  const body = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: 'source.json',
    observedAt: claim.observedAt, items: [] })
  writeFileSync(join(root, 'source.json'), body)
  let normalized = 0
  const data = { root, dbPath: join(root, 'metrics.sqlite'),
    sources: [{ id, type: 'item-snapshot', path: 'source.json', sha256: sha256(body) }],
    coverageNormalizer: () => { normalized += 1; return source('ignored').coverage } }
  const result = await admitApplicationRecords(data)
  expect(result).toEqual({ accepted: 0, rejected: [{ id, code: 'INVALID_SOURCE_ID' }] })
  expect(normalized).toBe(0)
  expect(readCalendarEvidence(data)).toEqual({ records: [], sources: [] })
})

it('admits object-array streams and rejects string-array streams without reaching normalization', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-boundary-stream-shape-')))
  roots.push(root)
  const write = (id, streams) => {
    const path = `${id}.json`
    const body = JSON.stringify({ schema: 'qa-progress-review-items/v1', sourceRef: path,
      observedAt: claim.observedAt, items: [], streams })
    writeFileSync(join(root, path), body)
    return { id, type: 'item-snapshot', path, sha256: sha256(body) }
  }
  let normalized = 0
  const data = { root, dbPath: join(root, 'metrics.sqlite'),
    sources: [write('object-streams', [{ id: 'rtt' }]), write('string-streams', ['rtt'])],
    coverageNormalizer: () => { normalized += 1; return source('ignored').coverage } }
  const result = await admitApplicationRecords(data)
  expect(result.accepted).toBe(1)
  expect(result.rejected).toEqual([{ id: 'string-streams', code: 'INVALID_PROJECTION_SHAPE' }])
  expect(normalized).toBe(1)
  expect(readCalendarEvidence(data).sources.map(item => item.id)).toEqual(['object-streams'])
})
