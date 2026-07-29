// Phase 1b (BCIN-8194) — subprocess smoke test for the `reingest-unit` verb.
//
// BCIN-8194's operator had to hand-append 6 corrective events to
// coverage_v3_unit_journal.json because ingestV3Results silently dropped any unit that was
// already terminal. This verb is the supported escape hatch that replaces that.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'

const RUNSTAGE = resolve(dirname(fileURLToPath(import.meta.url)), '../../lib/pipeline/runStage.mjs')
const UNIT_ID = 'campaign_00000001:master'

function seedRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'reingest-cli-'))
  const base = {
    coverage_contract_version: 3,
    feature_id: 'BCIN-8194',
    plan_sha256: 'deadbeef',
    campaigns: [{
      id: 'campaign_00000001', display_id: 'CMP-1', priority: 'P1', route: 'browser',
      status: 'pending', fixture: 'DSH_SnapshotCapable', idempotent: true,
      master: { surface: 'Android-Subscription', mode: 'consumption' },
      canaries: [], checks: [{ id: 'check_00000001' }], depends_on: [],
    }],
    checks: [{ check_id: 'check_00000001', action: 'a', oracle: 'o' }],
  }
  writeFileSync(
    join(runDir, 'coverage_execution_manifest.json'),
    JSON.stringify({ ...base, content_hash: freezeManifest(base).content_hash }),
  )
  return runDir
}

function writeUnit(runDir, result, attempt) {
  const dir = join(runDir, 'scenarios', UNIT_ID)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result))
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ scenario_id: UNIT_ID, attempt }))
}

const run = (runDir, ...args) =>
  spawnResilient(process.execPath, [RUNSTAGE, 'reingest-unit', runDir, ...args], { encoding: 'utf8', timeout: 20000 })

const journalEvents = (runDir) =>
  JSON.parse(readFileSync(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8')).events

describe('runStage reingest-unit (subprocess)', () => {
  it('lands a corrective event for an already-terminal unit without hand-editing the journal', { timeout: 80000 }, () => {
    const runDir = seedRun()
    try {
      writeUnit(runDir, {
        scenario_id: UNIT_ID, status: 'blocked', failure_kind: 'fixture',
        evidence: { observed: 'no Android client' },
      }, 1)
      const first = run(runDir, '--unit-id', UNIT_ID)
      expect(first.status, first.stderr).toBe(0)
      expect(journalEvents(runDir).filter((e) => e.unit_id === UNIT_ID)).toHaveLength(1)

      // The corrected result — same attempt on purpose, proving --unit-id forces the
      // re-ingest that the attempt gate alone would decline.
      writeUnit(runDir, {
        scenario_id: UNIT_ID, status: 'pass', evidence: { observed: 'corrected by operator' },
      }, 1)
      const second = run(runDir, '--unit-id', UNIT_ID)
      expect(second.status, second.stderr).toBe(0)
      expect(second.stdout).toMatch(/blocked -> pass/)

      const own = journalEvents(runDir).filter((e) => e.unit_id === UNIT_ID)
      expect(own).toHaveLength(2)
      expect(own[1].status).toBe('pass')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('refuses a unit that is not in the frozen manifest', { timeout: 40000 }, () => {
    const runDir = seedRun()
    try {
      const r = run(runDir, '--unit-id', 'campaign_deadbeef:master')
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/unknown unit/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('requires --unit-id', { timeout: 40000 }, () => {
    const runDir = seedRun()
    try {
      expect(run(runDir).status).not.toBe(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('refuses a run with no frozen v3 manifest', { timeout: 40000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reingest-cli-nov3-'))
    try {
      const r = run(runDir, '--unit-id', UNIT_ID)
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/v3 manifest/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
