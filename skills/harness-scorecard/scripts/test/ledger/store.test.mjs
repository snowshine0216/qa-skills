import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openStore } from '../../lib/ledger/store.mjs'

const row = (overrides = {}) => ({
  id: 'defect:BCIN-1', lane: 'defect', date: '2026-10-30', project: 'BCIN', view: null, job: null, model: null,
  facts: { resolution: 'Done' },
  source: { kind: 'jira-search', ref: 'jira:BCIN-1', hash: 'sha256:a', readAt: '2026-11-14T10:00:00Z' },
  ...overrides,
})

describe('openStore (real sqlite in a temp dir)', () => {
  let dir, store

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'harness-scorecard-store-'))
    store = openStore(join(dir, 'nested', 'ledger.sqlite'))
  })
  afterEach(() => { store.close(); rmSync(dir, { recursive: true, force: true }) })

  it('creates the database and parent folders on first open', () => {
    expect(existsSync(join(dir, 'nested', 'ledger.sqlite'))).toBe(true)
    expect(store.latestRows()).toEqual([])
  })

  it('appends a row as revision 1 and reads it back', () => {
    expect(store.appendRows([row()], '2026-11-14T10:00:01Z')).toEqual({ written: 1, unchanged: 0, rejected: [], retired: 0 })
    expect(store.latestRows()).toEqual([{ ...row(), revision: 1 }])
  })

  it('a re-read with identical content writes nothing; a changed fact writes revision 2', () => {
    store.appendRows([row()], 't1')
    const reread = row({ source: { ...row().source, readAt: '2026-11-15T00:00:00Z' } })
    expect(store.appendRows([reread], 't2')).toMatchObject({ written: 0, unchanged: 1 })
    expect(store.appendRows([row({ facts: { resolution: 'Will Not Fix' } })], 't3')).toMatchObject({ written: 1 })
    expect(store.latestRows()[0]).toMatchObject({ revision: 2, facts: { resolution: 'Will Not Fix' } })
    expect(store.allRevisions('defect:BCIN-1').map((r) => r.revision)).toEqual([1, 2])
  })

  it('rejects invalid rows with their validation errors and writes the valid ones', () => {
    const result = store.appendRows([row({ lane: 'nope' }), row({ id: 'defect:BCIN-2' })], 't')
    expect(result.written).toBe(1)
    expect(result.rejected).toEqual([expect.objectContaining({ id: 'defect:BCIN-1', errors: expect.arrayContaining([{ field: 'lane', code: 'UNKNOWN_LANE' }]) })])
  })

  it('refuses to overwrite an existing revision', () => {
    store.appendRows([row()], 't')
    expect(() => store.appendRows([row({ revision: 1, facts: { x: 1 } })], 't')).toThrow('REVISION_EXISTS')
  })

  it('stores receipts and seen-key events append-only and reads the latest presence per key', () => {
    store.appendReceipt({ sourceId: 'areview-summary', startedAt: 't0', finishedAt: 't1', status: 'ok', itemsRead: 3, itemsExpected: 3, quarantined: [], error: null })
    store.appendSeenKey({ key: 'BCIN-1', presence: 'listed', at: 't1', via: 'jira-search' })
    store.appendSeenKey({ key: 'BCIN-1', presence: 'gone', at: 't2', via: 'jira-search' })
    expect(store.receipts()).toEqual([expect.objectContaining({ sourceId: 'areview-summary', status: 'ok' })])
    expect(store.seenKeys()).toEqual([{ key: 'BCIN-1', presence: 'gone', firstSeenAt: 't1', lastAt: 't2', via: 'jira-search' }])
  })

  it('CR-M4 receipts are written in the same transaction as rows: a failing append writes neither', () => {
    store.appendRows([row()], 't')
    const receipt = { sourceId: 'areview-summary', status: 'ok', quarantined: [] }
    expect(() => store.appendRows([row({ revision: 1, facts: { x: 1 } })], 't2', { receipts: [receipt] })).toThrow('REVISION_EXISTS')
    expect(store.receipts()).toEqual([])
    store.appendRows([row({ id: 'defect:BCIN-2' })], 't3', { receipts: [receipt] })
    expect(store.receipts()).toHaveLength(1)
  })

  it('CR-M2 retireMissing retires rows of that source family a complete read no longer emits; a reappearing row comes back', () => {
    const tc = (id) => row({ id: `pipeline-tc:2026-11-06:J:${id}`, lane: 'pipeline-tc', facts: { origin: 'areview' }, source: { kind: 'areview-case', ref: 'r', hash: null, readAt: '2026-11-14T00:00:00Z' } })
    store.appendRows([tc('A'), tc('B'), row()], 't1')
    store.appendRows([tc('A')], 't2', { retireMissing: 'areview-' })
    expect(store.latestRows().map((r) => r.id)).toEqual(['defect:BCIN-1', 'pipeline-tc:2026-11-06:J:A'])
    expect(store.allRevisions('pipeline-tc:2026-11-06:J:B').at(-1)).toMatchObject({ retired: true, revision: 2 })
    store.appendRows([tc('A'), tc('B')], 't3', { retireMissing: 'areview-' })
    expect(store.latestRows().map((r) => r.id)).toContain('pipeline-tc:2026-11-06:J:B')
  })

  it('latestRows leaves out stored Grok rows (SPEC-verify-areview-cost D6) without deleting them', () => {
    const grok = row({ id: 'pipeline-tc:2026-11-06:J:G', lane: 'pipeline-tc', facts: { tc: 'G' }, source: { kind: 'grok-summary-json', ref: 'r', hash: null, readAt: '2026-11-14T00:00:00Z' } })
    const areview = row({ id: 'pipeline-tc:2026-11-06:J:A', lane: 'pipeline-tc', facts: { origin: 'areview' }, source: { kind: 'areview-case', ref: 'r', hash: null, readAt: '2026-11-14T00:00:00Z' } })
    const aiFiled = row({ id: 'defect:BCIN-9', facts: { labels: ['ai-filed'], regression: 'yes' } })
    expect(store.appendRows([grok, areview, aiFiled], 't1')).toMatchObject({ written: 3, rejected: [] })
    expect(store.latestRows().map((r) => r.id)).toEqual(['defect:BCIN-9', 'pipeline-tc:2026-11-06:J:A'])
    expect(store.allRevisions('pipeline-tc:2026-11-06:J:G')).toHaveLength(1)
  })

  it('retireMissing takes several families; a family not listed (its read failed) keeps its rows', () => {
    const of = (kind, id) => row({ id: `defect:${id}`, source: { kind, ref: 'r', hash: null, readAt: '2026-11-14T00:00:00Z' } })
    store.appendRows([of('jira-search', 'J1'), of('fixjobs-run', 'F1'), of('author-run', 'A1')], 't1')
    store.appendRows([], 't2', { retireMissing: ['jira-', 'fixjobs-'] })
    expect(store.latestRows().map((r) => r.id)).toEqual(['defect:A1'])
  })

  it('an { exact } family retires only that source kind, never a kind it is a prefix of (release 26.12 vs 26.12.1)', () => {
    const of = (kind, id) => row({ id: `defect:${id}`, source: { kind, ref: 'r', hash: null, readAt: '2026-11-14T00:00:00Z' } })
    store.appendRows([of('delivery-jira@26.12', 'D1'), of('delivery-jira@26.12.1', 'D2'), of('delivery-jira@27.1', 'D3')], 't1')
    expect(store.appendRows([], 't2', { retireMissing: [{ exact: 'delivery-jira@26.12' }] }).retired).toBe(1)
    expect(store.latestRows().map((r) => r.id)).toEqual(['defect:D2', 'defect:D3'])
  })

  it('reopening an existing store keeps its data (migration is idempotent)', () => {
    store.appendRows([row()], 't')
    store.close()
    store = openStore(join(dir, 'nested', 'ledger.sqlite'))
    expect(store.latestRows()).toHaveLength(1)
  })
})
