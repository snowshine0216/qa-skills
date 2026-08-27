// Task 6, Step 6 — subprocess smoke test for the atomic mark-check commit boundary's CLI
// entry point (markCheckCli.mjs, a thin shim around atomicUnitCommit.commitCheck — same
// shape as reconcileCli.mjs's shim around progressReconciler.reconcileProgress). Proves the
// CLI process boundary itself works (argv parsing, exit codes, on-disk journal write)
// rather than mocking atomicUnitCommit.mjs — the module under test is exercised as a real
// child process, matching the repo's subprocess-smoke convention (e.g. showStatus.test.mjs's
// "showStatus CLI" block).
import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const MARK_CHECK_CLI_PATH = resolve(SCRIPT_DIR, '../lib/scenario-execution/markCheckCli.mjs')
const NODE = process.execPath
const UNIT_ID = 'scenario-01--Library-Report--authoring'

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'auc-cli-'))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-07-15T00:00:00Z' }))
  mkdirSync(join(dir, 'scenarios', UNIT_ID), { recursive: true })
  // Seed manifest for v2-shaped UNIT_ID
  writeFileSync(join(dir, 'coverage_execution_manifest.json'), JSON.stringify({
    coverage_contract_version: 2,
    env_build_identity: { env: 'test-env', build: '11.6.0700' },
    execution_units: [{ id: UNIT_ID, coverage_depth: 'master' }],
    checks: [
      { check_id: 'check-date', unit_id: UNIT_ID, source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
    ],
  }))
  return dir
}

function runMarkCheck(args, opts = {}) {
  return spawnResilient(NODE, [MARK_CHECK_CLI_PATH, 'mark-check', ...args], {
    env: { ...process.env },
    timeout: NODE_TIMEOUT_MS, // measured node class — not a guessed 10000
    ...opts,
  })
}

describe('atomicUnitCommit.mjs CLI — mark-check subcommand', () => {
  it('exits 0 and writes the check journal file for a non-terminal status', { timeout: 45000 }, () => {
    const runDir = makeRunDir()
    try {
      const result = runMarkCheck([runDir, UNIT_ID, 'check-date', '--status', 'pending', '--attempt', '1', '--generation', '1'])
      expect(result.status).toBe(0)
      const journalPath = join(runDir, 'scenarios', UNIT_ID, 'check_journal.json')
      expect(existsSync(journalPath)).toBe(true)
      const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
      expect(journal).toHaveLength(1)
      expect(journal[0]).toMatchObject({ check_id: 'check-date', status: 'pending', attempt: 1, generation: 1 })
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('records one --generation flag as an aligned attempt and generation', { timeout: 45000 }, () => {
    const runDir = makeRunDir()
    try {
      const result = runMarkCheck([
        runDir, UNIT_ID, 'check-date', '--status', 'pending', '--generation', '2',
      ])
      expect(result.status).toBe(0)
      const journal = JSON.parse(readFileSync(
        join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'), 'utf8',
      ))
      expect(journal).toHaveLength(1)
      expect(journal[0]).toMatchObject({ attempt: 2, generation: 2 })
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('exits 0 for a terminal status with evidence, and redacts it on disk', { timeout: 45000 }, () => {
    const runDir = makeRunDir()
    try {
      const evidence = JSON.stringify({ console: ['authorization: Bearer abc.def.ghi'], network: [], screenshots: [] })
      const result = runMarkCheck([runDir, UNIT_ID, 'check-date', '--status', 'pass', '--evidence', evidence])
      expect(result.status).toBe(0)
      const journal = JSON.parse(readFileSync(join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'), 'utf8'))
      expect(journal[0].status).toBe('pass')
      expect(journal[0].evidence.console[0]).not.toContain('abc.def.ghi')
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('exits non-zero and writes NOTHING when a terminal status has no evidence', { timeout: 45000 }, () => {
    const runDir = makeRunDir()
    try {
      const result = runMarkCheck([runDir, UNIT_ID, 'check-date', '--status', 'fail'])
      expect(result.status).not.toBe(0)
      expect(existsSync(join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'))).toBe(false)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('exits non-zero on a stale-generation append', { timeout: 85000 }, () => {
    const runDir = makeRunDir()
    try {
      const first = runMarkCheck([runDir, UNIT_ID, 'check-date', '--status', 'pending', '--generation', '3'])
      expect(first.status).toBe(0)
      const second = runMarkCheck([runDir, UNIT_ID, 'check-date', '--status', 'pass', '--generation', '1', '--evidence', '{"note":"x"}'])
      expect(second.status).not.toBe(0)
      const journal = JSON.parse(readFileSync(join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'), 'utf8'))
      expect(journal).toHaveLength(1)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('exits 1 with a usage message when required args are missing', { timeout: 45000 }, () => {
    const result = runMarkCheck([])
    expect(result.status).toBe(1)
    expect(result.stderr.toString()).toMatch(/usage/i)
  })
})
