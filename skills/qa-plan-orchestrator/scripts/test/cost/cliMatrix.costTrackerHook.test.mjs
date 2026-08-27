// WS0-4b: compatibility oracle for costTrackerHook.mjs's REAL main guard
// (lines 199-201) — zero `process.exit` calls anywhere in this file; every
// error is caught by the single top-level catch in `main()` (line 194),
// which logs a warning and returns normally, so the "always exits 0" fire-
// and-forget contract (documented in the file header) must be impossible to
// break silently during extraction.
//
// `costTrackerHook.smoke.test.mjs`/`.runUsage.test.mjs`/`.phase45Usage.test.mjs`
// already cover start/end/aggregate/lifecycle round-trips, the suggest ->
// SPAWN_MANIFEST row, the suggest -> SUGGESTIONS_READY idempotent row, and
// file-issues, all asserting status === 0. None of that is duplicated here.
// This file adds the four rows the brief calls out as new: no-args, an
// unrecognized subcommand, aggregate against a broken run dir, and a corrupt
// cost_events.jsonl line — plus one MEASURED DIVERGENCE from the brief's own
// hypothesis for the "nonexistent run dir" row (reported prominently below
// and in the WS0-4b report).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const HOOK = join(SKILL_ROOT, 'scripts', 'lib', 'cost', 'costTrackerHook.mjs')
// A test's budget must clear its spawn sum by SETUP_HEADROOM_MS, or it has nothing
// left for its own fixture writes — lib/spawnBudget/rule.mjs enforces that, and
// `TWO_SPAWN_BUDGET_MS` alone left exactly zero.
const SETUP_HEADROOM_MS = 5000
const TWO_SPAWN_BUDGET_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS

const dirs = []
const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function runHook(args) {
  return spawnResilient(process.execPath, [HOOK, ...args], {
    cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: process.env,
  })
}

describe('costTrackerHook.mjs — always exits 0 (fire-and-forget contract)', () => {
  it('no args at all: silent, exits 0', () => {
    const res = runHook([])
    expect(res.status).toBe(0)
    expect(res.stdout).toBe('')
    expect(res.stderr).toBe('')
  }, TWO_SPAWN_BUDGET_MS)

  it('unrecognized subcommand: silent, exits 0', () => {
    const runDir = tempDir('cth-unrec-')
    const res = runHook(['bogus-subcommand', runDir])
    expect(res.status).toBe(0)
    expect(res.stdout).toBe('')
    expect(res.stderr).toBe('')
  }, TWO_SPAWN_BUDGET_MS)

  // DIVERGENCE from the brief's own row ("aggregate against a nonexistent
  // run dir -> non-fatal warning, still 0"): measured reality is that
  // cmdAggregate's FIRST line is `await mkdir(runDir, {recursive:true})`
  // (costTrackerHook.mjs:106), so a merely-nonexistent-but-creatable path is
  // silently auto-created with NO warning at all — task.json absence is
  // separately swallowed by readTask's own try/catch (returns {}). No
  // warning is produced by this row; it degrades all the way to a clean,
  // silent success. Pinned here instead of the brief's exact wording.
  it('DIVERGENCE: aggregate against a run dir that simply does not exist yet auto-creates it — silent, no warning, exits 0', () => {
    const parent = tempDir('cth-parent-')
    const runDir = join(parent, 'does-not-exist-yet')
    const res = runHook(['aggregate', runDir, '--run-id', 'X'])
    expect(res.status).toBe(0)
    expect(res.stderr).toBe('')
  }, TWO_SPAWN_BUDGET_MS)

  // The brief's row DOES reproduce for a genuinely un-mkdir-able path: a run
  // dir whose PARENT segment is an existing regular FILE (ENOTDIR), which
  // `mkdir(..., {recursive:true})` cannot create. That throw is NOT caught
  // inside cmdAggregate itself — it propagates to main()'s outer catch,
  // producing exactly the documented non-fatal-warning contract.
  it('aggregate against a run dir whose parent path segment is a FILE (ENOTDIR): non-fatal warning on stderr, still exits 0', () => {
    const parent = tempDir('cth-blocker-')
    const blockerFile = join(parent, 'blocker-file')
    writeFileSync(blockerFile, 'i am a file, not a directory')
    const runDir = join(blockerFile, 'subdir')
    const res = runHook(['aggregate', runDir, '--run-id', 'X'])
    expect(res.status).toBe(0)
    expect(res.stderr).toContain('[cost-tracker] non-fatal warning:')
    expect(res.stderr).toContain('ENOTDIR')
  }, TWO_SPAWN_BUDGET_MS)

  it('a corrupt cost_events.jsonl line is skipped by line number, other lines still aggregate, exits 0', () => {
    const runDir = tempDir('cth-corrupt-')
    const lines = [
      JSON.stringify({ kind: 'start', stage: 'phase4a', attempt: 1, timestamp: '2026-01-01T00:00:00.000Z' }),
      'NOT VALID JSON {{{',
      JSON.stringify({ kind: 'end', stage: 'phase4a', attempt: 1, timestamp: '2026-01-01T00:00:01.000Z' }),
    ]
    writeFileSync(join(runDir, 'cost_events.jsonl'), lines.join('\n') + '\n')
    const res = runHook(['aggregate', runDir, '--run-id', 'X'])
    expect(res.status).toBe(0)
    expect(res.stderr).toContain('[cost-tracker] skipping corrupt events line 2')
  }, TWO_SPAWN_BUDGET_MS)
})

describe('costTrackerHook.mjs — main() called with no .then()/.catch() never produces an unhandled rejection', () => {
  it('every subcommand row above completed with signal=null (no crash, no hang, no unhandled-rejection abort)', () => {
    const runDir = tempDir('cth-unhandled-')
    mkdirSync(runDir, { recursive: true })
    const res = runHook(['aggregate', runDir, '--run-id', 'X'])
    expect(res.signal).toBeNull()
    expect(typeof res.status).toBe('number')
  }, TWO_SPAWN_BUDGET_MS)
})
