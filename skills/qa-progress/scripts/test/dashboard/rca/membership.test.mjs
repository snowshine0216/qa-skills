import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { fixture, capture, issue } from './fixtures/candidates.mjs'
import { admitApplicationRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { projectRcaMembership } from '../../../lib/dashboard/rca/membership.mjs'
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
async function save(f, id, rows, options) {
  const result = await capture(f.root, id, rows, options)
  expect((await admitApplicationRecords({ root: f.root, sources: [result.descriptor], dbPath: f.appDbPath })).rejected).toEqual([])
  return result.result.snapshot
}
const view = f => projectRcaMembership({ ...readCalendarEvidence({ dbPath: f.appDbPath }), now: '2026-10-31T04:00:00Z' })
it('complete → partial → complete empty retains original last-good age, provisional adds and all history', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'a', [issue('1')], { at: '2026-10-28T04:00:00Z' })
  const b = await save(f, 'b', [issue('2')], { at: '2026-10-29T04:00:00Z', priorSnapshot: a, partial: true })
  expect(view(f).scopes[0]).toMatchObject({ status: 'partial', lastComplete: { reference: a, observedAt: '2026-10-28T04:00:00Z' },
    lastCompleteAgeMs: 259200000, provisionalIds: ['rca-candidate:2'] })
  expect(view(f).scopes[0].members.map(item => item.id)).toEqual(['rca-candidate:1', 'rca-candidate:2'])
  await save(f, 'empty', [], { at: '2026-10-30T04:00:00Z', priorSnapshot: b })
  expect(view(f).scopes[0]).toMatchObject({ status: 'complete', members: [], lastComplete: { observedAt: '2026-10-30T04:00:00Z' } })
  expect(view(f).scopes[0].history).toHaveLength(3)
})
it('different windows never retire a broader census; A→B→A preserves aliases and shared keys preserve IDs', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'a', [issue('1', 'OLD-1'), issue('2', 'OLD-1')], { at: '2026-10-28T04:00:00Z' })
  const b = await save(f, 'b', [issue('1', 'NEW-1')], { at: '2026-10-29T04:00:00Z', priorSnapshot: a })
  await save(f, 'c', [issue('1', 'OLD-1')], { at: '2026-10-30T04:00:00Z', priorSnapshot: b })
  await save(f, 'narrow', [], { at: '2026-10-31T04:00:00Z', from: '2026-10-27', priorSnapshot: a })
  const broad = view(f).scopes.find(scope => scope.window.start === '2026-10-24T16:00:00.000Z')
  expect(broad.members[0].aliases).toEqual(['NEW-1', 'OLD-1'])
  expect(broad.retainedMembers.map(item => item.id).sort()).toEqual(['rca-candidate:1', 'rca-candidate:2'])
  const before = readCalendarEvidence({ dbPath: f.appDbPath })
  const old = await capture(f.root, 'a', [issue('1', 'OLD-1'), issue('2', 'OLD-1')], { at: '2026-10-28T04:00:00Z' })
  await admitApplicationRecords({ root: f.root, sources: [old.descriptor], dbPath: f.appDbPath })
  expect(readCalendarEvidence({ dbPath: f.appDbPath })).toEqual(before)
  expect(view(f).scopes.find(scope => scope.queryFingerprint === broad.queryFingerprint).members[0].key).toBe('OLD-1')
})
it('equal conflicting observations remain ambiguous instead of using admission order', async () => {
  const f = fixture(); roots.push(f.root)
  await save(f, 'a', [issue('1')], { at: '2026-10-28T04:00:00Z' })
  await save(f, 'b', [issue('2')], { at: '2026-10-28T04:00:00Z' })
  expect(view(f).scopes[0]).toMatchObject({ status: 'ambiguous', members: [], lastComplete: null })
})
it('equivalent same-clock capture copies do not manufacture a membership conflict', async () => {
  const f = fixture(); roots.push(f.root)
  await save(f, 'equivalent-a', [issue('1')], { at: '2026-10-28T04:00:00Z' })
  await save(f, 'equivalent-b', [issue('1')], { at: '2026-10-28T04:00:00Z' })
  expect(view(f).scopes[0].status).toBe('complete')
  expect(view(f).scopes[0].members.map(item => item.id)).toEqual(['rca-candidate:1'])
})
it('pure membership does not invent an age without an explicit query clock', async () => {
  const f = fixture(); roots.push(f.root)
  await save(f, 'explicit-clock', [issue('1')], { at: '2026-10-28T04:00:00Z' })
  expect(projectRcaMembership(readCalendarEvidence({ dbPath: f.appDbPath })).scopes[0].lastCompleteAgeMs).toBeNull()
})
it('refreshes a retained member from its proved partial observation without refreshing carried peers', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'old', [issue('1', 'OLD-1'), issue('3', 'STAY-3')], { at: '2026-10-28T04:00:00Z' })
  const b = await save(f, 'new', [issue('1', 'NEW-1'), issue('2')], {
    at: '2026-10-29T04:00:00Z', priorSnapshot: a, partial: true,
  })
  const scope = view(f).scopes[0]
  expect(scope).toMatchObject({ status: 'partial', lastCompleteAgeMs: 259200000, provisionalIds: ['rca-candidate:2'] })
  expect(scope.members.find(item => item.id === 'rca-candidate:1')).toMatchObject({
    key: 'NEW-1', observedAt: '2026-10-29T04:00:00Z', sourceRef: b.path,
    provisional: false, aliases: ['NEW-1', 'OLD-1'],
  })
  expect(scope.members.find(item => item.id === 'rca-candidate:3')).toMatchObject({
    key: 'STAY-3', observedAt: '2026-10-28T04:00:00Z', sourceRef: a.path, provisional: false,
  })
})
it('does not resurrect departed members carried into a newer partial capture', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'old', [issue('1')], { at: '2026-10-28T04:00:00Z' })
  await save(f, 'empty', [], { at: '2026-10-29T04:00:00Z', priorSnapshot: a })
  await save(f, 'stale-carry', [issue('2')], {
    at: '2026-10-30T04:00:00Z', priorSnapshot: a, partial: true,
  })
  const scope = view(f).scopes[0]
  expect(scope.members.map(item => item.id)).toEqual(['rca-candidate:2'])
  expect(scope.provisionalIds).toEqual(['rca-candidate:2'])
  expect(scope.retainedMembers.some(item => item.id === 'rca-candidate:1')).toBe(true)
})
it('keeps conflicting positive observations ambiguous when a later partial merely carries them', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'base', [issue('1', 'OLD-1')], { at: '2026-10-28T04:00:00Z' })
  const b = await save(f, 'positive-a', [issue('1', 'A-1')], {
    at: '2026-10-29T04:00:00Z', priorSnapshot: a, partial: true,
  })
  await save(f, 'positive-b', [issue('1', 'B-1')], {
    at: '2026-10-29T04:00:00Z', priorSnapshot: a, partial: true,
  })
  await save(f, 'carried', [], { at: '2026-10-30T04:00:00Z', priorSnapshot: b, partial: true })
  const raw = readCalendarEvidence({ dbPath: f.appDbPath })
  for (const sources of [raw.sources, [...raw.sources].reverse()]) {
    const scope = projectRcaMembership({ ...raw, sources }).scopes[0]
    expect(scope).toMatchObject({ status: 'ambiguous', members: [], lastComplete: null })
    expect(scope.history).toHaveLength(4)
  }
})
it('compares equivalent membership facts independently of source and record traversal order', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'equivalent-first', [issue('1'), issue('2')], { at: '2026-10-28T04:00:00Z' })
  await save(f, 'equivalent-second', [issue('1'), issue('2')], {
    at: '2026-10-28T04:00:00Z', priorSnapshot: a,
  })
  const raw = readCalendarEvidence({ dbPath: f.appDbPath })
  const meaning = input => {
    const scope = projectRcaMembership(input).scopes[0]
    return { status: scope.status, members: scope.members.map(item => [item.id, item.key, item.observedAt, item.aliases]).sort(),
      proofs: scope.history.map(entry => entry.reference).sort((a, b) => a.path.localeCompare(b.path)) }
  }
  expect(meaning(raw).status).toBe('complete')
  expect(meaning({ records: [...raw.records].reverse(), sources: [...raw.sources].reverse() })).toEqual(meaning(raw))
})
it('keeps missing or unorderable competing positive item clocks ambiguous', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'old', [issue('1', 'OLD-1')], { at: '2026-10-28T04:00:00Z' })
  const b = await save(f, 'new', [issue('1', 'NEW-1')], {
    at: '2026-10-29T04:00:00Z', priorSnapshot: a, partial: true,
  })
  const raw = readCalendarEvidence({ dbPath: f.appDbPath })
  for (const observedAt of [null, '2026-10-29']) {
    const records = raw.records.map(record => ({ ...record, sourceRevisions: record.sourceRevisions.map(revision =>
      revision.sourcePath === b.path ? { ...revision, item: { ...revision.item, observedAt } } : revision) }))
    expect(projectRcaMembership({ records, sources: raw.sources }).scopes[0]).toMatchObject({
      status: 'ambiguous', members: [], lastComplete: null,
    })
  }
})
it('a newer complete census supersedes older partial facts and conflicts', async () => {
  const f = fixture(); roots.push(f.root)
  const a = await save(f, 'old-a', [issue('1', 'A-1')], { at: '2026-10-28T04:00:00Z', partial: true })
  await save(f, 'old-b', [issue('1', 'B-1')], { at: '2026-10-28T04:00:00Z', partial: true })
  const c = await save(f, 'complete', [issue('1', 'CURRENT-1')], { at: '2026-10-29T04:00:00Z', priorSnapshot: a })
  expect(view(f).scopes[0]).toMatchObject({ status: 'complete', provisionalIds: [], members: [{
    key: 'CURRENT-1', sourceRef: c.path, observedAt: '2026-10-29T04:00:00Z', provisional: false,
  }] })
})
