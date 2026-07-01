// skills/fix-tracker/scripts/test/sweep.test.mjs
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSweep } from '../lib/sweep.mjs'
import { addEntry, writeState } from '../lib/registry.mjs'
import { snapshotPath } from '../lib/paths.mjs'

let ROOT
beforeEach(() => { ROOT = mkdtempSync(join(tmpdir(), 'fix-tracker-sweep-')) })

const TOPO = JSON.parse(readFileSync(join(process.cwd(), 'skills/fix-tracker/config/topology.json'), 'utf8'))
const PR = { owner: 'mstr-modules', repo: 'react-object-browser', number: 457 }
const CFG = { jql: '', thresholds: { stallHours: 24, autoStallHours: 6 }, archiveDays: 3 }
const NOW = '2026-07-01T12:00:00Z'

function builtFix() {
  return {
    rootPr: PR, release_line: 'm2021',
    hops: [
      { repo: 'mstr-modules/react-object-browser', kind: 'human', merged: true, merged_at: '2026-06-30T09:00:00Z', published_version: '3.16.73' },
      { repo: 'mstr-modules/react-report-editor', kind: 'human', merged: true, merged_at: '2026-06-30T11:00:00Z', published_version: '1.2607.22' },
      { repo: 'mstr-kiai/web-dossier', kind: 'automated', merged: true, merged_at: null, downstream_change: { type: 'commit', ref: '6be12ea0' } },
    ],
    terminal: { war: { result: 'SUCCESS', warVersion: 'V' }, image: { result: 'SUCCESS', dockerTag: 'T' }, seen: true, since: '2026-06-30T12:00:00Z' },
    resolved_at: '2026-06-30T12:00:00Z',
  }
}

describe('runSweep', () => {
  it('resolves each registry entry, classifies, writes snapshot.json', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const deps = { github: {}, jenkins: {}, jira: {},
      resolveFn: () => builtFix() }
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps, now: NOW })
    expect(snap.fixes).toHaveLength(1)
    expect(snap.fixes[0].column).toBe('built')
    expect(existsSync(snapshotPath(ROOT))).toBe(true)
    expect(JSON.parse(readFileSync(snapshotPath(ROOT), 'utf8')).fixes[0].column).toBe('built')
  })

  it('does not re-resolve a fully Built fix cached in state', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    writeState(ROOT, PR, { ...builtFix(), column: 'built' })
    const resolveFn = vi.fn(() => builtFix())
    runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(resolveFn).not.toHaveBeenCalled()
  })

  it('isolates a per-fix resolve failure into an error card', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => { throw new Error('gh 500') }
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(snap.fixes[0].column).toBe('stalled')
    expect(snap.fixes[0].error).toContain('gh 500')
  })

  // B5 regression: a swallowed resolve failure with no stderr log is
  // indistinguishable from a systemic failure (e.g. gh auth expiry hitting every
  // fix) when running from a cron. processFix's catch must log before returning
  // the isolated error card.
  it('logs the resolve failure to stderr (console.error) while still isolating it', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => { throw new Error('gh 500') }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
      expect(snap.fixes[0].column).toBe('stalled')
      expect(spy).toHaveBeenCalled()
      expect(spy.mock.calls.some((args) => `${args.join(' ')}`.includes('gh 500'))).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('merges JQL seed and keeps a Queued (awaiting-PR) entry', () => {
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: ['BCIN-9001'], error: null })
    const botFn = () => [] // no PR yet
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO,
      config: { ...CFG, jql: 'labels = fix-tracker' },
      deps: { resolveFn, jqlFn, botFn }, now: NOW })
    expect(snap.fixes.some((f) => f.queued === true && f.key === 'BCIN-9001')).toBe(true)
  })

  it('swallows a JQL error (advisory) without failing the sweep', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: [], error: 'jira 400' })
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: { ...CFG, jql: 'bad' },
      deps: { resolveFn, jqlFn }, now: NOW })
    expect(snap.fixes).toHaveLength(1)
  })

  // B9 regression: seedFromJql destructured only `keys` off jqlFn's return, silently
  // discarding the `error` field even though it was already computed. Advisory means
  // never crash the sweep — it does not mean the error is invisible.
  it('logs the discarded jqlFn error via console.warn (advisory, still visible)', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: [], error: 'jira 400' })
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      runSweep({ repoRoot: ROOT, topology: TOPO, config: { ...CFG, jql: 'bad' },
        deps: { resolveFn, jqlFn }, now: NOW })
      expect(spy.mock.calls.some((args) => `${args.join(' ')}`.includes('jira 400'))).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  // B3 regression: a failing bot probe on one queued Jira key (e.g. jira-cli /
  // execFileSync throwing) must not abort the whole sweep before any fix resolves
  // or snapshot.json is written (spec §9 — per-fix failures isolated).
  it('isolates a failing botFn probe for one queued key: sweep still resolves other fixes + writes a snapshot, key stays Queued', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: ['BCIN-9001', 'BCIN-9002'], error: null })
    const botFn = (key) => {
      if (key === 'BCIN-9001') throw new Error('jira-cli auth expired')
      return [] // BCIN-9002: no PR yet either
    }
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO,
      config: { ...CFG, jql: 'labels = fix-tracker' },
      deps: { resolveFn, jqlFn, botFn }, now: NOW })
    // the other registry entry still resolved and made it into the snapshot
    expect(snap.fixes.some((f) => f.key === 'BCIN-8897' && f.column === 'built')).toBe(true)
    // both queued keys remain Queued (the throwing one is not silently dropped or promoted)
    expect(snap.fixes.some((f) => f.key === 'BCIN-9001' && f.queued === true)).toBe(true)
    expect(snap.fixes.some((f) => f.key === 'BCIN-9002' && f.queued === true)).toBe(true)
    expect(existsSync(snapshotPath(ROOT))).toBe(true)
  })

  // F2 regression: registry.mjs's shouldArchive is implemented + unit-tested but
  // was never called from runSweep, so Built fixes never actually archived
  // despite FIX_TRACKER_ARCHIVE_DAYS existing (spec §6 "Recently shipped" strip /
  // §9 archive-on-sweep). A Built fix older than archiveDays must land in a new
  // snapshot.archived array, not in snapshot.fixes.
  it('archives a Built fix older than archiveDays into snapshot.archived, not snapshot.fixes', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const oldBuilt = { ...builtFix(), resolved_at: '2026-06-20T12:00:00Z' } // 11 days before NOW
    const resolveFn = () => oldBuilt
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(snap.fixes.some((f) => f.key === 'BCIN-8897')).toBe(false)
    expect(snap.archived.some((f) => f.key === 'BCIN-8897' && f.column === 'built')).toBe(true)
  })

  it('keeps a recent Built fix (younger than archiveDays) in snapshot.fixes, not archived', () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix() // resolved_at 2026-06-30T12:00:00Z, ~0 days before NOW
    const snap = runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(snap.fixes.some((f) => f.key === 'BCIN-8897' && f.column === 'built')).toBe(true)
    expect(snap.archived.some((f) => f.key === 'BCIN-8897')).toBe(false)
  })
})
