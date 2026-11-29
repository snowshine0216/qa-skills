// exploreRun: one explore-run row per qa-test-explore run folder (SPEC-nft-feature-stage §2). Pure builder
// over what the I/O edge read, plus the folder walk over real temp folders.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { buildExploreRunRow, exploreStateOf } from '../../../lib/readers/skills/exploreRun.mjs'
import { readExploreRuns } from '../../../lib/readers/skills/exploreRunIndex.mjs'

const READ_AT = '2026-11-29T04:00:00Z'
const summary = (status, extra = {}) => ({ schema: 'qa-test-explore-run/v1', runId: '20261127-073311', key: 'PILOT-X9', startedAt: '2026-11-27T07:34:17Z', endedAt: '2026-11-27T07:46:30Z', status, ...extra })
const stamp = (startedAt, endedAt = null) => ({ schema: 1, skill: 'qa-test-explore', startedAt, ...(endedAt ? { endedAt } : {}) })

describe('exploreStateOf', () => {
  it('no summary: running while every stamp is open, incomplete once a stamp ended', () => {
    expect(exploreStateOf({ summary: null, stamps: [stamp('2026-11-27T07:00:00Z')], triaged: false })).toBe('running')
    expect(exploreStateOf({ summary: null, stamps: [stamp('2026-11-27T07:00:00Z', '2026-11-27T07:10:00Z')], triaged: false })).toBe('incomplete')
  })

  it('a summary: ok is awaiting triage until triage.json exists; stopped and invalid stand', () => {
    expect(exploreStateOf({ summary: summary('ok'), stamps: [], triaged: false })).toBe('awaiting-triage')
    expect(exploreStateOf({ summary: summary('ok'), stamps: [], triaged: true })).toBe('triaged')
    expect(exploreStateOf({ summary: summary('stopped'), stamps: [], triaged: false })).toBe('stopped')
    expect(exploreStateOf({ summary: summary('invalid'), stamps: [], triaged: true })).toBe('invalid')
    expect(exploreStateOf({ summary: summary('weird'), stamps: [], triaged: false })).toBe('stopped')
  })
})

describe('buildExploreRunRow', () => {
  const input = { key: 'BCIN-77', run: '20261127-073311', summary: summary('ok', { liveMinutes: 12.2 }), stamps: [], triaged: false, ref: 'qa-test-explore/BCIN-77/20261127-073311/summary.json', hash: null, fallbackTime: Date.parse('2026-11-28T00:00:00Z') }

  it('is a valid ledger row keyed by its folder, dated by the Shanghai day it started', () => {
    const row = buildExploreRunRow(input, READ_AT)
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row).toMatchObject({ id: 'explore-run:BCIN-77:20261127-073311', lane: 'explore-run', date: '2026-11-27', project: 'BCIN' })
    expect(row.facts).toEqual({ key: 'BCIN-77', run: '20261127-073311', state: 'awaiting-triage', status: 'ok', liveMinutes: 12.2 })
    expect(row.source).toEqual({ kind: 'qa-test-explore', ref: input.ref, hash: null, readAt: READ_AT })
  })

  it('without a summary: dated by the first stamp start, else the folder time', () => {
    const running = { ...input, summary: null, stamps: [stamp('2026-11-28T17:00:00Z')] }
    expect(buildExploreRunRow(running, READ_AT)).toMatchObject({ date: '2026-11-29', facts: { state: 'running', status: null, liveMinutes: null } })
    expect(buildExploreRunRow({ ...input, summary: null }, READ_AT).date).toBe('2026-11-28')
  })

  it('a folder named for a non-Jira key (a pilot label) has no project', () => {
    expect(buildExploreRunRow({ ...input, key: 'PILOT-X9' }, READ_AT).project).toBeNull()
  })
})

describe('readExploreRuns (real temp folders)', () => {
  let root
  const write = (rel, body) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), typeof body === 'string' ? body : JSON.stringify(body)) }
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'hs-explore-')) })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  it('one row per run folder with a summary or a stamp; other folders are skipped', () => {
    write('PILOT-X9/20261127-073311/summary.json', summary('ok'))
    write('PILOT-X9/20261127-073311/triage.json', { classes: [] })
    write('PILOT-X9/20261128-090000/receipts/session-claude-a.json', stamp('2026-11-28T01:00:00Z'))
    write('X9/canary-grid/trace.json', {})
    const out = readExploreRuns(root, READ_AT)
    expect(out.rows.map((r) => [r.id, r.facts.state])).toEqual([
      ['explore-run:PILOT-X9:20261127-073311', 'triaged'], ['explore-run:PILOT-X9:20261128-090000', 'running'],
    ])
    expect(out.rows[0].source.hash).toMatch(/^sha256:/)
    expect(out).toMatchObject({ itemsRead: 2, quarantine: [] })
  })

  it('an unreadable summary is quarantined and its folder gives no row', () => {
    write('PILOT-X9/r1/summary.json', '{not json')
    const out = readExploreRuns(root, READ_AT)
    expect(out.rows).toEqual([])
    expect(out.quarantine).toMatchObject([{ ref: 'qa-test-explore/PILOT-X9/r1/summary.json', reason: 'JSON_UNPARSEABLE' }])
  })

  it('does not follow a symlinked run folder', () => {
    write('real/r1/summary.json', summary('ok'))
    mkdirSync(join(root, 'PILOT-X9'))
    symlinkSync(join(root, 'real', 'r1'), join(root, 'PILOT-X9', 'r1'))
    expect(readExploreRuns(root, READ_AT).rows.map((r) => r.id)).toEqual(['explore-run:real:r1'])
  })
})
