import { afterEach, expect, it } from 'vitest'
import { rmSync, readFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { localFixture, localSource, member } from './fixtures/local.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'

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
