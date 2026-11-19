// The scorecard ledger, read-only: a real ledger.sqlite written by the scorecard's own store (in a
// temp data root), then read here. Missing, unreadable or locked → unavailable, never a throw.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { dataPaths } from '../../../../harness-scorecard/scripts/lib/cli/paths.mjs'
import { openStore } from '../../../../harness-scorecard/scripts/lib/ledger/store.mjs'
import { readGrokLedger } from '../../lib/outcomes/grokLedger.mjs'

const row = (date, tc, over = {}, facts = {}) => ({
  id: `pipeline-tc:${date}:Menubar:${tc}`, lane: 'pipeline-tc', date, project: null, view: 'ReportEditor', job: 'Menubar', model: null,
  facts: { tc, triage: 'possible-prod', hand: null, known: false, build: 1030, spec: 'ReportEditor_menubar.spec.js', inSummary: true, ...facts },
  source: { kind: 'grok-summary-json', ref: `review/${date}.json`, hash: null, readAt: `${date}T09:00:00Z` },
  ...over,
})

let root
let paths
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'ar-ledger-'))
  paths = dataPaths(root)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const seed = (rows) => {
  const store = openStore(paths.store)
  store.appendRows(rows, '2026-11-18T10:00:00Z')
  store.close()
}

describe('readGrokLedger', () => {
  it('reads the latest revision of pipeline-tc rows dated on or after `since`, as Grok calls', () => {
    seed([row('2026-10-01', 'TC1'), row('2026-11-17', 'TC85654'), { ...row('2026-11-17', 'TC2'), lane: 'fix', id: 'fix:x' }])
    seed([row('2026-11-17', 'TC85654', {}, { hand: 'product' })]) // a second revision
    const out = readGrokLedger(root, { since: '2026-10-20' })
    expect(out.ok).toBe(true)
    expect(out.calls.map((c) => [c.id, c.ledgerSettled])).toEqual([['pipeline-tc:2026-11-17:Menubar:TC85654', true]])
  })

  it('never writes the ledger: its bytes and mtime are unchanged by a read', () => {
    seed([row('2026-11-17', 'TC85654')])
    const before = { bytes: readFileSync(paths.store), mtime: statSync(paths.store).mtimeMs }
    readGrokLedger(root, { since: '2026-10-20' })
    expect(readFileSync(paths.store).equals(before.bytes)).toBe(true)
    expect(statSync(paths.store).mtimeMs).toBe(before.mtime)
  })

  it('reads owner corrections from corrections.jsonl (read-only)', () => {
    seed([row('2026-11-17', 'TC85654')])
    mkdirSync(paths.dir, { recursive: true })
    const correction = { id: 'c1', rowId: 'pipeline-tc:2026-11-17:Menubar:TC85654', field: 'verdict', to: 'not-real', reason: 'r', actor: 'owner', at: '2026-11-18T01:00:00Z' }
    writeFileSync(paths.corrections, `${JSON.stringify(correction)}\n`)
    expect(readGrokLedger(root, { since: '2026-10-20' }).corrections).toEqual([correction])
  })

  it('a missing ledger is unavailable (and creates nothing)', () => {
    expect(readGrokLedger(root, { since: '2026-10-20' })).toEqual({ ok: false, reason: 'ledger missing', calls: [], corrections: [] })
    expect(() => statSync(paths.store)).toThrow()
  })

  it('an unreadable ledger is unavailable', () => {
    mkdirSync(paths.dir, { recursive: true })
    writeFileSync(paths.store, 'not a database at all, just text that is long enough to have a header')
    const out = readGrokLedger(root, { since: '2026-10-20' })
    expect(out).toMatchObject({ ok: false, calls: [] })
    expect(out.reason).toMatch(/^ledger unreadable or locked/)
  })

  it('a ledger locked by a writer is unavailable', () => {
    seed([row('2026-11-17', 'TC85654')])
    const { DatabaseSync } = loadNodeSqlite()
    const writer = new DatabaseSync(paths.store)
    writer.exec('BEGIN EXCLUSIVE')
    try {
      const out = readGrokLedger(root, { since: '2026-10-20' })
      expect(out).toMatchObject({ ok: false, calls: [] })
      expect(out.reason).toMatch(/^ledger unreadable or locked/)
    } finally {
      writer.exec('ROLLBACK')
      writer.close()
    }
  })
})
