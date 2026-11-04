import { replayVerificationRequest } from '../../../lib/rtt/verification/transport.mjs'
import { it, expect } from 'vitest'
import { rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fixture, providerPackage, issue } from './fixtures/provider.mjs'
import { captureRtt } from '../../../lib/dashboard/rtt/capability.mjs'
import { readRttSource } from '../../../lib/dashboard/rtt/evidence.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { admitApplicationRecords, readCalendarEvidence, listRetainedRecords } from '../../../lib/dashboard/record-store.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'
import { localSource, member } from '../sync/fixtures/local.mjs'
const window = calendarRange('2026-10-27', '2026-10-27')
const read = f => readRttSource({ root: f.root, rtt: f.rtt, captured: captureRtt(f.rtt), request: { window } })
it('raw metadata and client effective/query flags cannot establish RTT proof or guess a legacy site', async () => {
  const f = fixture()
  try {
    const descriptor = localSource(f, 'spoof', [member('42', { metadata: { issueId: '42', rttEvidence: { complete: true },
      qualification: { state: 'complete' }, effective: { outcome: 'pass' } } })], {
      rttEvidence: { observations: [issue()] }, qualification: { state: 'complete' } })
    expect(await admitApplicationRecords({ root: f.root, sources: [descriptor], dbPath: f.appDbPath })).toMatchObject({ accepted: 1 })
    const evidence = readCalendarEvidence({ dbPath: f.appDbPath })
    const result = projectCalendar({ ...evidence, range: window })
    expect(result.span.rtt.retainedCount).toBe(0)
    expect(result.rtt.details[0].selection).toBe('identity-unproven')
    expect(result.sources[0].envelope.rttEvidence).toBeUndefined()
    expect(result.rtt.details[0].gaps.map(gap => gap.code)).toContain('immutable-identity-unproven')
    expect(listRetainedRecords({ dbPath: f.appDbPath })[0]).toMatchObject({ id: 'jira:42',
      rtt: { qualification: { state: 'qualified', code: 'LEGACY_VERIFICATION_PROOF_UNPROVEN' } } })
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
it('hash mismatch refuses the original package before source/item admission', async () => {
  const f = fixture()
  try {
    writeFileSync(join(f.root, f.rtt.package.path), JSON.stringify(providerPackage([])))
    await expect(read(f)).rejects.toThrow('HASH_MISMATCH')
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
it('same intake source ID with different content/descriptor conflicts and rollback preserves original records', async () => {
  const f = fixture()
  try {
    const result = await read(f)
    const source = result.receipt.source
    const descriptor = { ...source, type: 'rtt-verification-evidence' }
    await admitApplicationRecords({ root: f.root, dbPath: f.appDbPath, sources: [descriptor] })
    const bytes = JSON.stringify({ schema: 'qa-progress-rtt-evidence/v1', observations: [], sources: [] })
    writeFileSync(join(f.root, 'changed.json'), bytes)
    await expect(admitApplicationRecords({ root: f.root, dbPath: f.appDbPath,
      sources: [{ ...descriptor, path: 'changed.json', sha256: sha256(bytes) }] })).rejects.toThrow('SOURCE_ID_CONFLICT')
    expect(listRetainedRecords({ dbPath: f.appDbPath })).toHaveLength(1)
    expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources).toHaveLength(1)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

it('seals only necessary sanitized provider originals while retaining verification body and clock', async () => {
  const item = issue()
  item.fields.comment.comments[0].author = { password: 'synthetic-sensitive-field' }
  item.fields.assignee = { emailAddress: 'synthetic@example.invalid' }
  const f = fixture(providerPackage([item]))
  try {
    const result = await read(f)
    const original = result.source.rttEvidence.observations[0]
    expect(original.comments.entries[0]).toEqual({ id: 'e2', body: 'ai-verify: pass', created: '2026-10-27T10:00:00+0800' })
    expect(original.issue.fields.assignee).toBeUndefined()
    expect(original.issue.fields.comment.comments[0].author).toBeUndefined()
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

it('refuses unsafe live verification content before writing any sealed bytes', async () => {
  const f = fixture()
  try {
    const item = issue()
    item.fields.comment.comments[0].body = 'ai-verify: pass — password=synthetic-unsafe-body'
    const rtt = { mode: 'live', site: f.rtt.site, request: replayVerificationRequest(providerPackage([item])) }
    await expect(readRttSource({ root: f.root, rtt, captured: captureRtt(rtt), request: { window, backfill: true } })).rejects.toThrow('UNSAFE_CONTENT')
    expect(existsSync(join(f.root, 'output/qa-progress/dashboard/rtt/evidence'))).toBe(false)
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})

it('does not hide a malformed retained catalog when Jira is configured', async () => {
  const f = fixture()
  try {
    const { reviewPaths } = await import('../../../lib/dashboard/registry.mjs')
    const { captureSources } = await import('../../../lib/dashboard/sync/catalog.mjs')
    writeFileSync(reviewPaths(f.root).registryPath, '{malformed')
    expect(() => captureSources(f.root, undefined, f.rtt)).toThrow('LOCAL_CATALOG_UNAVAILABLE')
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
