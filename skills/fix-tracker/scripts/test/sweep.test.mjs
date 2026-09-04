// skills/fix-tracker/scripts/test/sweep.test.mjs
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSweep, stickyTerminal } from '../lib/sweep.mjs'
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
  it('resolves each registry entry, classifies, writes snapshot.json', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const deps = { github: {}, jenkins: {}, jira: {},
      resolveFn: () => builtFix() }
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps, now: NOW })
    expect(snap.fixes).toHaveLength(1)
    expect(snap.fixes[0].column).toBe('built')
    expect(existsSync(snapshotPath(ROOT))).toBe(true)
    expect(JSON.parse(readFileSync(snapshotPath(ROOT), 'utf8')).fixes[0].column).toBe('built')
  })

  it('does not re-resolve a fully Built fix cached in state', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    writeState(ROOT, PR, { ...builtFix(), column: 'built' })
    const resolveFn = vi.fn(() => builtFix())
    await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(resolveFn).not.toHaveBeenCalled()
  })

  it('re-resolves a Built legacy terminal when its root now has a generic route', async () => {
    const routedPr = { owner: 'mstr-modules', repo: 'react-report-editor', number: 1706 }
    addEntry(ROOT, { key: 'BCIN-1706', root_pr: routedPr, release_line: 'm2021', source: 'add' })
    writeState(ROOT, routedPr, { ...builtFix(), rootPr: routedPr, release_line: 'm2021', column: 'built' })
    const upgraded = { ...builtFix(), rootPr: routedPr, release_line: 'm2021', terminal: { targets: [{ id: 'web-dossier-war', required: true, matches: [{ number: 3, result: 'SUCCESS' }] }] } }
    const resolveFn = vi.fn(() => upgraded)
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(resolveFn).toHaveBeenCalledOnce()
    expect(snap.fixes[0].terminal.targets[0].id).toBe('web-dossier-war')
  })

  it('uses cached release line to migrate a URL-added legacy record', async () => {
    const routedPr = { owner: 'mstr-modules', repo: 'react-report-editor', number: 1706 }
    addEntry(ROOT, { key: null, root_pr: routedPr, release_line: null, source: 'url' })
    writeState(ROOT, routedPr, { ...builtFix(), rootPr: routedPr, release_line: 'm2021', column: 'built' })
    const resolveFn = vi.fn(() => ({ ...builtFix(), rootPr: routedPr, release_line: 'm2021', terminal: { targets: [{ id: 'web-dossier-war', required: true, matches: [] }] } }))
    await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(resolveFn).toHaveBeenCalledOnce()
  })

  it('fails before JQL or fix resolution when the route catalog is invalid', async () => {
    const bad = { ...TOPO, routes: { broken: { m2021: { repository: 'broken', release_line: 'm2021', propagation: { kind: 'direct-source' }, terminal: { targets: [] } } } } }
    const jqlFn = vi.fn()
    const resolveFn = vi.fn()
    await expect(runSweep({ repoRoot: ROOT, topology: bad, config: { ...CFG, jql: 'anything' }, deps: { jqlFn, resolveFn }, now: NOW })).rejects.toThrow('Invalid route catalog')
    expect(jqlFn).not.toHaveBeenCalled()
    expect(resolveFn).not.toHaveBeenCalled()
  })

  it('passes one resolver evidence context to every active resolution', async () => {
    addEntry(ROOT, { key: 'A', root_pr: PR, release_line: 'm2021', source: 'add' })
    addEntry(ROOT, { key: 'B', root_pr: { ...PR, number: 458 }, release_line: 'm2021', source: 'add' })
    const resolveFn = vi.fn(() => builtFix())
    await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { github: {}, resolveFn }, now: NOW })
    expect(resolveFn.mock.calls[0][0].evidenceContext).toBe(resolveFn.mock.calls[1][0].evidenceContext)
  })

  it('preserves cached generic target evidence when a fresh resolution errors', async () => {
    addEntry(ROOT, { key: 'A', root_pr: PR, release_line: 'm2021', source: 'add' })
    const cached = { ...builtFix(), terminal: { targets: [{ id: 'war', matches: [{ number: 1, evidence: { ancestor: 'safe-sha' } }] }] } }
    writeState(ROOT, PR, cached)
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { github: {}, resolveFn: () => { throw new Error('network unavailable') } }, now: NOW })
    expect(snap.fixes[0]).toMatchObject({ column: 'stalled', terminal: { targets: [{ id: 'war', matches: [{ evidence: { ancestor: 'safe-sha' } }] }] } })
  })

  it('re-resolves a Built generic-target route to retain later containing matches', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const genericBuilt = { ...builtFix(), column: 'built', terminal: { targets: [{ id: 'war', required: true, matches: [{ number: 1, result: 'SUCCESS' }] }] } }
    writeState(ROOT, PR, genericBuilt)
    const resolveFn = vi.fn(() => ({ ...genericBuilt, terminal: { targets: [{ id: 'war', required: true, matches: [{ number: 2, result: 'SUCCESS' }] }] } }))
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(resolveFn).toHaveBeenCalledOnce()
    expect(snap.fixes[0].terminal.targets[0].matches.map((match) => match.number)).toEqual([1, 2])
  })

  it('isolates a per-fix resolve failure into an error card', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => { throw new Error('gh 500') }
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(snap.fixes[0].column).toBe('stalled')
    expect(snap.fixes[0].error).toContain('gh 500')
  })

  // B5 regression: a swallowed resolve failure with no stderr log is
  // indistinguishable from a systemic failure (e.g. gh auth expiry hitting every
  // fix) when running from a cron. processFix's catch must log before returning
  // the isolated error card.
  it('logs the resolve failure to stderr (console.error) while still isolating it', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => { throw new Error('gh 500') }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
      expect(snap.fixes[0].column).toBe('stalled')
      expect(spy).toHaveBeenCalled()
      expect(spy.mock.calls.some((args) => `${args.join(' ')}`.includes('gh 500'))).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  it('merges JQL seed and keeps a Queued (awaiting-PR) entry', async () => {
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: ['BCIN-9001'], error: null })
    const botFn = () => [] // no PR yet
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO,
      config: { ...CFG, jql: 'labels = fix-tracker' },
      deps: { resolveFn, jqlFn, botFn }, now: NOW })
    expect(snap.fixes.some((f) => f.queued === true && f.key === 'BCIN-9001')).toBe(true)
  })

  it('swallows a JQL error (advisory) without failing the sweep', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: [], error: 'jira 400' })
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: { ...CFG, jql: 'bad' },
      deps: { resolveFn, jqlFn }, now: NOW })
    expect(snap.fixes).toHaveLength(1)
  })

  // B9 regression: seedFromJql destructured only `keys` off jqlFn's return, silently
  // discarding the `error` field even though it was already computed. Advisory means
  // never crash the sweep — it does not mean the error is invisible.
  it('logs the discarded jqlFn error via console.warn (advisory, still visible)', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: [], error: 'jira 400' })
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await runSweep({ repoRoot: ROOT, topology: TOPO, config: { ...CFG, jql: 'bad' },
        deps: { resolveFn, jqlFn }, now: NOW })
      expect(spy.mock.calls.some((args) => `${args.join(' ')}`.includes('jira 400'))).toBe(true)
    } finally {
      spy.mockRestore()
    }
  })

  // B3 regression: a failing bot probe on one queued Jira key (e.g. jira-cli /
  // execFileSync throwing) must not abort the whole sweep before any fix resolves
  // or snapshot.json is written (spec §9 — per-fix failures isolated).
  it('isolates a failing botFn probe for one queued key: sweep still resolves other fixes + writes a snapshot, key stays Queued', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix()
    const jqlFn = () => ({ keys: ['BCIN-9001', 'BCIN-9002'], error: null })
    const botFn = (key) => {
      if (key === 'BCIN-9001') throw new Error('jira-cli auth expired')
      return [] // BCIN-9002: no PR yet either
    }
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO,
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
  it('archives a Built fix older than archiveDays into snapshot.archived, not snapshot.fixes', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const oldBuilt = { ...builtFix(), first_built_at: '2026-06-20T12:00:00Z', resolved_at: '2026-06-20T12:00:00Z' } // 11 days before NOW
    const resolveFn = () => oldBuilt
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(snap.fixes.some((f) => f.key === 'BCIN-8897')).toBe(false)
    expect(snap.archived.some((f) => f.key === 'BCIN-8897' && f.column === 'built')).toBe(true)
  })

  it('keeps a recent Built fix (younger than archiveDays) in snapshot.fixes, not archived', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const resolveFn = () => builtFix() // resolved_at 2026-06-30T12:00:00Z, ~0 days before NOW
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn }, now: NOW })
    expect(snap.fixes.some((f) => f.key === 'BCIN-8897' && f.column === 'built')).toBe(true)
    expect(snap.archived.some((f) => f.key === 'BCIN-8897')).toBe(false)
  })

  // BCIN-8897 retention race: a terminal war/image seen in an earlier sweep gets discarded
  // by Jenkins before this sweep runs, so the fresh resolve returns a null terminal. A
  // non-Built cached fix is re-resolved every sweep (only Built short-circuits), so without
  // stickiness a known-good war/image would flip back to null. stickyTerminal preserves it.
  it('sticky terminal: a re-resolve that loses a discarded build keeps the previously-seen war', async () => {
    addEntry(ROOT, { key: 'BCIN-8897', root_pr: PR, release_line: 'm2021', source: 'add' })
    const prior = { ...builtFix(), column: 'building',
      terminal: { war: { number: 33951, result: 'SUCCESS', warVersion: '11.6.0700.01415' }, image: null, seen: true, since: '2026-06-30T12:00:00Z' } }
    writeState(ROOT, PR, prior)
    const freshNull = { ...builtFix(), terminal: { war: null, image: null, seen: true, since: '2026-06-30T12:00:00Z' } }
    const snap = await runSweep({ repoRoot: ROOT, topology: TOPO, config: CFG, deps: { resolveFn: () => freshNull }, now: NOW })
    expect(snap.fixes[0].terminal.war).toEqual({ number: 33951, result: 'SUCCESS', warVersion: '11.6.0700.01415' })
  })
})

describe('stickyTerminal (pure: a cached non-null war/image survives a null re-resolve)', () => {
  const withTerm = (t) => ({ terminal: t })

  it('backfills war/image from cache when the fresh resolve lost them (build aged out)', async () => {
    const fresh = withTerm({ war: null, image: null, seen: true, since: 'S' })
    const cached = withTerm({ war: { number: 1, result: 'SUCCESS', warVersion: 'V' }, image: { number: 2, result: 'SUCCESS', dockerTag: 'T' } })
    const out = stickyTerminal(fresh, cached)
    expect(out.terminal.war).toEqual({ number: 1, result: 'SUCCESS', warVersion: 'V' })
    expect(out.terminal.image).toEqual({ number: 2, result: 'SUCCESS', dockerTag: 'T' })
  })

  it('a cached non-null war wins over a fresh one (stable first-seen version, no drift as builds age out)', async () => {
    const fresh = withTerm({ war: { number: 99, result: 'SUCCESS', warVersion: 'NEWER' }, image: null })
    const cached = withTerm({ war: { number: 1, result: 'SUCCESS', warVersion: 'ORIGINAL' }, image: null })
    expect(stickyTerminal(fresh, cached).terminal.war.warVersion).toBe('ORIGINAL')
  })

  it('uses the fresh terminal when there is no cached state (first resolve)', async () => {
    const fresh = withTerm({ war: { number: 5, result: 'SUCCESS', warVersion: 'V' }, image: null, seen: true })
    expect(stickyTerminal(fresh, null).terminal.war.warVersion).toBe('V')
  })

  it('preserves fresh non-terminal fields (hops) and the fresh seen/since', async () => {
    const fresh = { hops: [1, 2], terminal: { war: null, image: null, seen: true, since: 'S' } }
    const cached = { terminal: { war: { warVersion: 'V' }, image: null } }
    const out = stickyTerminal(fresh, cached)
    expect(out.hops).toEqual([1, 2])
    expect(out.terminal.seen).toBe(true)
    expect(out.terminal.since).toBe('S')
  })
})

describe('stickyTerminal generic target history', () => {
  it('keeps previously observed matches and adds fresh retained matches by target id', () => {
    const fresh = { terminal: { targets: [{ id: 'war', matches: [{ number: 2, result: 'RUNNING' }] }] } }
    const cached = { terminal: { targets: [{ id: 'war', matches: [{ number: 1, result: 'SUCCESS' }] }] } }
    expect(stickyTerminal(fresh, cached).terminal.targets[0].matches.map((match) => match.number)).toEqual([1, 2])
  })
})
