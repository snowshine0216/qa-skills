// skills/fix-tracker/scripts/test/registry.test.mjs
import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  loadRegistry, addEntry, removeEntry, mergeJqlSeed, promoteQueued, shouldArchive, applyBuiltLifecycle, writeState, readState,
} from '../lib/registry.mjs'

let ROOT
beforeEach(() => { ROOT = mkdtempSync(join(tmpdir(), 'fix-tracker-')) })

const PR = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }

describe('registry add/load/remove', () => {
  it('loads empty when absent', () => {
    expect(loadRegistry(ROOT)).toEqual({ entries: [] })
  })
  it('adds then dedupes by state key', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const reg = addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    expect(reg.entries).toHaveLength(1)
    expect(loadRegistry(ROOT).entries).toHaveLength(1)
  })
  it('removes by state key', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const reg = removeEntry(ROOT, 'mstr-modules__react-object-browser__457')
    expect(reg.entries).toHaveLength(0)
  })
})

describe('mergeJqlSeed (pure) — Queued awaiting-PR entries', () => {
  it('adds new keys as root_pr:null jql entries, skips existing keys', () => {
    const reg = { entries: [{ key: 'BCIN-8897', root_pr: PR, source: 'add' }] }
    const next = mergeJqlSeed(reg, ['BCIN-8897', 'BCIN-9001'], '2026-07-01T00:00:00Z')
    expect(next.entries).toHaveLength(2)
    const seeded = next.entries.find((e) => e.key === 'BCIN-9001')
    expect(seeded).toMatchObject({ key: 'BCIN-9001', root_pr: null, source: 'jql', added_at: '2026-07-01T00:00:00Z' })
    expect(reg.entries).toHaveLength(1) // input unmutated
  })
})

describe('promoteQueued (pure)', () => {
  it('sets root_pr on a queued entry and keeps the grouping key', () => {
    const e = promoteQueued({ key: 'BCIN-9001', root_pr: null, source: 'jql' }, PR)
    expect(e.root_pr).toEqual(PR)
    expect(e.key).toBe('BCIN-9001')
  })
})

describe('shouldArchive (pure)', () => {
  const now = '2026-07-10T00:00:00Z'
  it('archives a Built fix older than N days', () => {
    expect(shouldArchive({ column: 'built', resolved_at: '2026-07-01T00:00:00Z' }, now, 3)).toBe(true)
  })
  it('does not archive a recent Built fix', () => {
    expect(shouldArchive({ column: 'built', resolved_at: '2026-07-09T00:00:00Z' }, now, 3)).toBe(false)
  })
  it('never archives a non-Built fix', () => {
    expect(shouldArchive({ column: 'building', resolved_at: '2026-01-01T00:00:00Z' }, now, 3)).toBe(false)
  })
  it('ages a Built fix from immutable first_built_at before later resolved timestamps', () => {
    expect(shouldArchive({ column: 'built', first_built_at: '2026-07-01T00:00:00Z', resolved_at: '2026-07-09T00:00:00Z' }, now, 3)).toBe(true)
  })
})

describe('applyBuiltLifecycle (pure)', () => {
  it('sets a new timestamp once and preserves it when a later sweep remains Built', () => {
    const first = applyBuiltLifecycle({ column: 'built' }, null, '2026-07-01T00:00:00Z')
    const later = applyBuiltLifecycle({ column: 'built' }, first, '2026-07-09T00:00:00Z')
    expect(first).toMatchObject({ first_built_at: '2026-07-01T00:00:00Z', built_at: '2026-07-01T00:00:00Z' })
    expect(later).toMatchObject({ first_built_at: '2026-07-01T00:00:00Z', built_at: '2026-07-01T00:00:00Z' })
  })
})

describe('state file round-trip', () => {
  it('writes then reads a per-fix state file; null when absent', () => {
    expect(readState(ROOT, PR)).toBeNull()
    writeState(ROOT, PR, { hops: [], terminal: null })
    expect(readState(ROOT, PR)).toEqual({ hops: [], terminal: null })
  })
})
