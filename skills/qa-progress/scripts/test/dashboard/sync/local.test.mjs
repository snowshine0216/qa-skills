import { afterEach, expect, it } from 'vitest'
import { rmSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { localFixture, localSource, member } from './fixtures/local.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { nativeFixture, writeRun, request as nativeRequest, settle } from '../feature-execution/fixtures/native.mjs'
import { sha256 } from '../../../lib/dashboard/source.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const request = { window: calendarRange('2026-10-27', '2026-10-27') }
function fixture(items, extra) {
  const options = localFixture()
  roots.push(options.root)
  const descriptor = localSource(options, 'mixed', items, extra)
  return { ...options, captured: { descriptor }, request }
}

it('retains independent valid members and quarantines every duplicate with original hash and ordinal', async () => {
  const options = fixture([member('1'), member('2', { key: null }), member('3', { eventTime: 'bad' }),
    member('4'), member('4'), member('5', { eventTime: null }),
    member('6', { eventTime: '2026-10-28T01:00:00Z' })])
  const original = readFileSync(join(options.root, options.captured.descriptor.path))
  const result = await readLocalSource(options)
  expect(result.source.items.map(item => item.id)).toEqual(['jira:1', 'jira:5', 'jira:6'])
  expect(result.receipt).toMatchObject({ retainedItems: 3, inRequestedRangeItems: 1, rejectedItems: 4,
    untimedIds: ['jira:5'], excludedIds: ['jira:6'], rejectedMembers: [
      { index: 1, code: 'INVALID_ITEM' }, { index: 2, code: 'INVALID_ITEM' },
      { index: 3, code: 'DUPLICATE_ITEM_ID' }, { index: 4, code: 'DUPLICATE_ITEM_ID' },
    ] })
  expect(result.receipt.rejectedMembers.every(item => item.sourceSha256 === options.captured.descriptor.sha256)).toBe(true)
  expect(readFileSync(join(options.root, options.captured.descriptor.path))).toEqual(original)
})

it('rejects an entire source before salvage if any original member contains unsafe content', async () => {
  const options = fixture([member('1'), member('2', { key: null, password: 'synthetic' })])
  await expect(readLocalSource(options)).rejects.toThrow('UNSAFE_CONTENT')
})

it('verifies all input dependencies before salvaging any independent member', async () => {
  const options = fixture([member('1'), member('2', { key: null })], {
    inputs: [{ path: 'missing.json', sha256: 'a'.repeat(64) }],
  })
  await expect(readLocalSource(options)).rejects.toThrow()
})

it('rejects hash tampering, unsafe references and symlinks before member isolation', async () => {
  const badHash = fixture([member('1'), member('2', { key: null })])
  await expect(readLocalSource({ ...badHash, captured: { descriptor: {
    ...badHash.captured.descriptor, sha256: 'a'.repeat(64),
  } } })).rejects.toThrow('HASH_MISMATCH')
  const unsafe = fixture([member('1')], { inputs: [{ path: '../unsafe.json', sha256: 'b'.repeat(64) }] })
  await expect(readLocalSource(unsafe)).rejects.toThrow('UNSAFE_PATH')
  const link = fixture([member('1')])
  symlinkSync(join(link.root, link.captured.descriptor.path), join(link.root, 'link.json'))
  await expect(readLocalSource({ ...link, captured: { descriptor: {
    ...link.captured.descriptor, path: 'link.json',
  } } })).rejects.toThrow('UNSAFE_SYMLINK')
})

it('preserves date-only observation precision without inventing an instant or historical coverage', async () => {
  const options = fixture([member('1')], { observedAt: null, observedDate: '2026-10-28' })
  expect((await readLocalSource(options)).receipt).toMatchObject({ observedAt: null,
    observedDate: '2026-10-28', observationPrecision: 'date', coverage: { claims: [] } })
})

async function retainedFeature(skipped = true) {
  const options = nativeFixture()
  roots.push(options.root)
  writeRun(options.plansRoot, { name: 'good', start: '2026-10-27 23:55' })
  if (skipped) {
    const invalid = writeRun(options.plansRoot, { name: 'invalid-summary', start: '2026-10-27 13:00' })
    writeFileSync(invalid, readFileSync(invalid, 'utf8').replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 9 | 2 | 1 | 1 | 99 |'))
  }
  const executor = createSyncExecutor({ ...options, sync: { rtt: null, github: null, rca: null,
    feature: options.feature, clock: () => '2026-10-30T00:00:00Z' } })
  try {
    executor.start(nativeRequest())
    const native = await settle(executor)
    const source = readCalendarEvidence({ dbPath: options.appDbPath }).sources[0]
    return { ...options, request, native, captured: { descriptor: {
      id: source.id, type: source.envelope.type, path: source.path, sha256: source.sha256 } } }
  } finally { executor.close() }
}

it('preserves validated native skipped-member qualification when reading the same retained Feature capture', async () => {
  const options = await retainedFeature()
  const result = await readLocalSource({ ...options, captured: { descriptor: {
    ...options.captured.descriptor, partial: false, featureEvidence: { skipped: [] } } } })
  expect(options.native.state).toBe('partial')
  expect(result.partial).toBe(true)
  expect(result.receipt).toMatchObject({ adapter: 'Retained local evidence', reason: 'FEATURE_RUNS_QUALIFIED',
    skipped: options.native.sources[0].receipt.skipped, gaps: options.native.sources[0].receipt.gaps,
    observedAt: '2026-10-30T00:00:00Z', retainedItems: 3, units: { executionRuns: 1, candidates: 2 }, rejectedItems: 0, coverage: { claims: [] } })
  expect(result.source.items[0]).toMatchObject({ eventTime: '2026-10-27T15:55:00.000Z',
    featureExecution: { originalId: 'BCIN-1/good', summary: { tc: { pass: 9, fail: 2, blocked: 1, notRun: 1, total: 13 } } } })
})

it('keeps a readable nonexhaustive retained Feature capture successful when no native members were skipped', async () => {
  const options = await retainedFeature(false)
  const result = await readLocalSource(options)
  expect(options.native.state).toBe('succeeded')
  expect(result.partial).toBe(false)
  expect(result.receipt).toMatchObject({ adapter: 'Retained local evidence', reason: null,
    skipped: [], gaps: [], retainedItems: 2, units: { executionRuns: 1, candidates: 1 }, coverage: { claims: [] } })
})

it.each(['item-snapshot', 'collection'])('ignores generic partial flags and copied Feature qualification on %s', async type => {
  const options = fixture([member('1')])
  const descriptor = { ...options.captured.descriptor, type, partial: true,
    featureEvidence: { skipped: [{ code: 'FEATURE_RUN_SKIPPED' }] } }
  const data = { ...JSON.parse(readFileSync(join(options.root, descriptor.path), 'utf8')),
    ...(type === 'collection' ? { schema: 'qa-progress-daily-collection/v1', knownItems: [], observations: [] } : {}),
    partial: true, rejected: true, gaps: [{ code: 'FEATURE_RUN_SKIPPED' }], featureEvidence: descriptor.featureEvidence }
  const bytes = JSON.stringify(data)
  writeFileSync(join(options.root, descriptor.path), bytes)
  const result = await readLocalSource({ ...options, captured: { descriptor: { ...descriptor, sha256: sha256(bytes) } } })
  expect(result.partial).toBe(false)
  expect(result.source.featureEvidence).toBeUndefined()
  expect(result.receipt).toMatchObject({ adapter: 'Retained local evidence', rejectedMembers: [],
    gaps: [{ code: 'FEATURE_RUN_SKIPPED' }] })
  expect(result.receipt.skipped).toBeUndefined()
})

it('rejects a tampered retained native capture and unsafe path before supplying partial qualification', async () => {
  const options = await retainedFeature()
  await expect(readLocalSource({ ...options, captured: { descriptor: {
    ...options.captured.descriptor, sha256: 'a'.repeat(64) } } })).rejects.toThrow('HASH_MISMATCH')
  await expect(readLocalSource({ ...options, captured: { descriptor: {
    ...options.captured.descriptor, path: '../capture.json' } } })).rejects.toThrow('UNSAFE_PATH')
})
