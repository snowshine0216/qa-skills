// Task 6 — the atomic mark-check commit boundary (commitCheck) + commitUnit's v2
// check_results/fingerprint/coverage_depth extension to result.json, with v1
// byte-preservation as the regression guard.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commitCheck, commitUnit } from '../lib/unit-commit/atomicUnitCommit.mjs'

const EVIDENCE = { screenshots: ['scenarios/scenario-01--Library-Report--authoring/screenshots/001.png'], console: [], network: [] }
const UNIT_ID = 'scenario-01--Library-Report--authoring'
// Fix A2 (part 2, controller-directed): a v2-shaped id can only exist in
// production when a frozen manifest produced it — pairing UNIT_ID (v2-shaped)
// with "no coverage_execution_manifest.json" models an impossible-in-
// production combination that reconcileFromDisk's guard now (correctly)
// rejects. The two "pure v1 run" tests below test commitUnit's OWN v1-vs-v2
// check_results branching (manifest absent -> no check_results key), which
// needs a REALISTIC v1 identity to do that without tripping the v2 guard.
const V1_UNIT_ID = 'scenario-01'

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'auc-check-'))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-07-15T00:00:00Z' }))
  return dir
}

function readJournal(runDir, unitId) {
  return JSON.parse(readFileSync(join(runDir, 'scenarios', unitId, 'check_journal.json'), 'utf8'))
}

function seedScenarioResult(runDir, id, overrides = {}) {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({
    scenario_id: id, status: 'pass',
    started_at: '2026-07-15T00:00:00Z', completed_at: '2026-07-15T00:01:00Z',
    steps_total: 2, steps_pass: 2,
    ...overrides,
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: `execute-${id}`, task: 'y'.repeat(40), output_file: join(runDir, 'scenarios', id, 'result.json') }, env: { QA_BROWSER_UNIT_ID: id } } }],
  }))
}

function seedManifest(runDir) {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
    coverage_contract_version: 2,
    env_build_identity: { env: 'test-env', build: '11.6.0700' },
    execution_units: [{ id: UNIT_ID, coverage_depth: 'master' }],
    checks: [
      { check_id: 'check-date', unit_id: UNIT_ID, source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
      { check_id: 'check-string', unit_id: UNIT_ID, source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
    ],
  }))
}

// Same shape as seedManifest, but the second check is predeclared CONDITIONAL —
// omitting it is legitimate and must never be reported as a missing required check.
function seedManifestWithConditional(runDir) {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
    coverage_contract_version: 2,
    env_build_identity: { env: 'test-env', build: '11.6.0700' },
    execution_units: [{ id: UNIT_ID, coverage_depth: 'master' }],
    checks: [
      { check_id: 'check-date', unit_id: UNIT_ID, source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
      { check_id: 'check-char', unit_id: UNIT_ID, source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Char', fixture_name: 'QA-MetricType-Report', coverage_depth: 'secondary', status_kind: 'conditional' },
    ],
  }))
}

// Only the pending-required diagnostic — commitUnit warns for unrelated reasons too
// (error-code coercion, findings sync), and those must not pollute the assertion.
function pendingWarnings(spy) {
  return spy.mock.calls.filter((args) => String(args[0]).includes('required checks still pending'))
}

describe('commitCheck — atomic mark-check commit boundary', () => {
  it('rejects a v2-shaped unitId with no manifest, and writes NOTHING to disk', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      // v2-shaped id, but NO coverage_execution_manifest.json — must fail before any write
      try {
        await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pending', attempt: 1, generation: 1 })
        expect.fail('should have rejected')
      } catch (err) {
        expect(err.code).toBe('V2_MANIFEST_REQUIRED')
      }
      expect(existsSync(join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'))).toBe(false)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('accepts a v2-shaped unitId when a valid readable manifest is present', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pending', attempt: 1, generation: 1 })
      const journal = readJournal(runDir, UNIT_ID)
      expect(journal).toHaveLength(1)
      expect(journal[0]).toMatchObject({ check_id: 'check-date', status: 'pending' })
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('accepts a v1-shaped unitId with no manifest (legacy back-compat)', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, V1_UNIT_ID)
      await commitCheck({ runDir, unitId: V1_UNIT_ID, checkId: 'check-date', status: 'pending', attempt: 1, generation: 1 })
      const journal = readJournal(runDir, V1_UNIT_ID)
      expect(journal).toHaveLength(1)
      expect(journal[0]).toMatchObject({ check_id: 'check-date', status: 'pending' })
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('creates the per-unit check journal file and appends one event', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pending', attempt: 1, generation: 1 })
      const journal = readJournal(runDir, UNIT_ID)
      expect(journal).toHaveLength(1)
      expect(journal[0]).toMatchObject({ check_id: 'check-date', status: 'pending' })
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('sequential commits APPEND — the journal grows, earlier events are preserved', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pending', attempt: 1, generation: 1 })
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'in_progress', attempt: 1, generation: 1 })
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
      const journal = readJournal(runDir, UNIT_ID)
      expect(journal.map((e) => e.status)).toEqual(['pending', 'in_progress', 'pass'])
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('rejects a terminal commit with no evidence and writes NOTHING to disk', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await expect(commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1 }))
        .rejects.toThrow(/evidence/i)
      expect(existsSync(join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'))).toBe(false)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('rejects a stale-generation commit and leaves the on-disk journal unchanged', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pending', attempt: 3, generation: 3 })
      const before = readJournal(runDir, UNIT_ID)
      await expect(commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE }))
        .rejects.toThrow(/stale/i)
      expect(readJournal(runDir, UNIT_ID)).toEqual(before)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('rejects an old attempt after a newer start acquires lifecycle ownership without writing a journal', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      writeFileSync(join(runDir, 'events.jsonl'), [
        { kind: 'scenario_start', stage: 'execution', id: UNIT_ID, scenario_id: UNIT_ID, attempt: 1 },
        { kind: 'scenario_attempt_stalled', stage: 'execution', id: UNIT_ID, scenario_id: UNIT_ID, attempt: 1 },
        { kind: 'scenario_start', stage: 'execution', id: UNIT_ID, scenario_id: UNIT_ID, attempt: 2 },
      ].map(JSON.stringify).join('\n') + '\n')

      await expect(commitCheck({
        runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pending',
        attempt: 1, generation: 1,
      })).rejects.toMatchObject({ code: 'ATTEMPT_NOT_ACTIVE' })

      expect(existsSync(join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'))).toBe(false)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('rejects split retry identity before writing a journal', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)

      await expect(commitCheck({
        runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pending',
        attempt: 1, generation: 2,
      })).rejects.toMatchObject({ code: 'RETRY_IDENTITY_MISMATCH' })

      expect(existsSync(join(runDir, 'scenarios', UNIT_ID, 'check_journal.json'))).toBe(false)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('a value-check failure does not block a subsequent commit for a different check', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE })
      await expect(commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-string', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE }))
        .resolves.toBeTruthy()
      expect(readJournal(runDir, UNIT_ID)).toHaveLength(2)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})

describe('commitUnit — v2 check_results extension (coexists with v1 aggregate fields)', () => {
  it('merges check_results + coverage_depth into result.json when a manifest + journal exist', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
      await commitUnit({ runDir, kind: 'scenario', unitId: UNIT_ID, attempt: 1, generation: 1 })

      const result = JSON.parse(readFileSync(join(runDir, 'scenarios', UNIT_ID, 'result.json'), 'utf8'))
      // v1 fields preserved exactly
      expect(result.scenario_id).toBe(UNIT_ID)
      expect(result.status).toBe('pass')
      expect(result.steps_total).toBe(2)
      expect(result.steps_pass).toBe(2)
      // v2 additions
      expect(result.check_results).toHaveLength(2)
      const dateCheck = result.check_results.find((c) => c.check_id === 'check-date')
      expect(dateCheck.status).toBe('pass')
      expect(dateCheck.fixture_name).toBe('QA-MetricType-Report')
      const stringCheck = result.check_results.find((c) => c.check_id === 'check-string')
      expect(stringCheck.status).toBe('pending')
      expect(result.coverage_depth).toBe('master')
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('a pure v1 run (no coverage_execution_manifest.json) writes result.json with NO check_results key at all', async () => {
    const runDir = makeRunDir()
    try {
      seedScenarioResult(runDir, V1_UNIT_ID)
      await commitUnit({ runDir, kind: 'scenario', unitId: V1_UNIT_ID, attempt: 1, generation: 1 })
      const result = JSON.parse(readFileSync(join(runDir, 'scenarios', V1_UNIT_ID, 'result.json'), 'utf8'))
      expect(result).not.toHaveProperty('check_results')
      expect(result.steps_total).toBe(2)
      expect(result.steps_pass).toBe(2)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })
})

// P1 #374 4.1 — a commit that leaves required checks `pending` used to be completely
// silent about WHICH ones, so the operator had nothing to act on. This is a diagnostic
// only: it must never change the committed result status or the commit's success/failure.
describe('commitUnit — names the required checks still pending at commit time', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('warns ONCE naming check-string when a required check was never journaled', async () => {
    const runDir = makeRunDir()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
      await commitUnit({ runDir, kind: 'scenario', unitId: UNIT_ID, attempt: 1, generation: 1 })

      const warned = pendingWarnings(warn)
      expect(warned).toHaveLength(1)
      expect(warned[0][0]).toBe(`[atomicUnitCommit] required checks still pending for ${UNIT_ID}: check-string`)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('lists EVERY pending required check, comma-separated and sorted', async () => {
    const runDir = makeRunDir()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      // Nothing journaled at all — both required checks are still pending.
      await commitUnit({ runDir, kind: 'scenario', unitId: UNIT_ID, attempt: 1, generation: 1 })

      const warned = pendingWarnings(warn)
      expect(warned).toHaveLength(1)
      expect(warned[0][0]).toBe(`[atomicUnitCommit] required checks still pending for ${UNIT_ID}: check-date, check-string`)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT warn when the only omitted check is predeclared CONDITIONAL', async () => {
    const runDir = makeRunDir()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifestWithConditional(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
      await commitUnit({ runDir, kind: 'scenario', unitId: UNIT_ID, attempt: 1, generation: 1 })

      expect(pendingWarnings(warn)).toHaveLength(0)
      const result = JSON.parse(readFileSync(join(runDir, 'scenarios', UNIT_ID, 'result.json'), 'utf8'))
      expect(result.check_results.find((c) => c.check_id === 'check-char').status).toBe('conditional')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT warn when every required check reached a terminal status', async () => {
    const runDir = makeRunDir()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-string', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE })
      await commitUnit({ runDir, kind: 'scenario', unitId: UNIT_ID, attempt: 1, generation: 1 })

      expect(pendingWarnings(warn)).toHaveLength(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT warn for a pure v1 run (no manifest, so no checks to be pending)', async () => {
    const runDir = makeRunDir()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      seedScenarioResult(runDir, V1_UNIT_ID)
      await commitUnit({ runDir, kind: 'scenario', unitId: V1_UNIT_ID, attempt: 1, generation: 1 })
      expect(pendingWarnings(warn)).toHaveLength(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('is diagnostic ONLY — the warning changes neither the committed status nor the commit outcome', async () => {
    const runDir = makeRunDir()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      seedScenarioResult(runDir, UNIT_ID)
      seedManifest(runDir)
      await commitCheck({ runDir, unitId: UNIT_ID, checkId: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })

      // Resolves (no new failure mode) even though a required check is still pending.
      const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: UNIT_ID, attempt: 1, generation: 1 })
      expect(meta.scenario_id).toBe(UNIT_ID)

      expect(pendingWarnings(warn)).toHaveLength(1)
      const result = JSON.parse(readFileSync(join(runDir, 'scenarios', UNIT_ID, 'result.json'), 'utf8'))
      expect(result.status).toBe('pass') // unchanged by the diagnostic
      expect(result.check_results.find((c) => c.check_id === 'check-string').status).toBe('pending')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
