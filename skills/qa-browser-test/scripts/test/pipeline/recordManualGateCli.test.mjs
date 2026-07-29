// BCIN-8194 follow-up — subprocess smoke test for the `record-manual-gate` verb.
//
// The other half of the upstream routing fix. Once qa-plan-orchestrator derives a campaign's
// route from its master surface, a mobile/Workstation/manual master is `route: mobile` (etc.),
// which GATED_ROUTES freezes `manual_required` — and `manual_required` is in
// V3_COMPLETION_BLOCKERS, so `v3ExecutionDispatch` throws
// "has unresolved manual_required units; record the manual gate result before completion".
//
// Before this verb, nothing could record one. The run had exactly two outs: hand-write a
// result.json and `reingest-unit` it (per unit, nine times for BCIN-8194), or waive the
// run-accounting gates wholesale. Neither says what a manual gate result IS — who ran it,
// off-browser, and what they saw.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'

// Budgets below are RUNTIME-MEASURED, not read off the source: an instrumented
// full-suite run recorded the spawns each test actually makes, which is the only
// way to count children reached through a helper or inside a loop. Each is
// sum(spawns x MAX_ATTEMPTS x that spawn's timeout) — the rule
// test-support/spawnResilient.mjs states and lib/spawnTimeoutBudget.mjs enforces
// only where it can see, which is `it()` bodies with lexical spawns (its limit #1).
//
// Comments go ABOVE each declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
// 5 spawn(s) x MAX_ATTEMPTS x their timeout
const FIVE_SPAWN_BUDGET_MS = 200000

const RUNSTAGE = resolve(dirname(fileURLToPath(import.meta.url)), '../../lib/pipeline/runStage.mjs')
const GATED_UNIT = 'campaign_00000001:master'
const OPEN_UNIT = 'campaign_00000002:master'

// Two units: one frozen `manual_required` behind a mobile route (the gate), one ordinary
// pending browser unit (which must NOT be closeable this way).
function seedRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'record-manual-gate-'))
  const base = {
    coverage_contract_version: 3,
    feature_id: 'BCIN-8194',
    plan_sha256: 'deadbeef',
    campaigns: [
      {
        id: 'campaign_00000001', display_id: 'CMP-1', priority: 'P1', route: 'mobile',
        status: 'manual_required', fixture: 'DSH_SnapshotCapable', idempotent: true,
        master: { surface: 'Android-Subscription', mode: 'consumption' },
        canaries: [], checks: [{ id: 'check_00000001' }], depends_on: [],
      },
      {
        id: 'campaign_00000002', display_id: 'CMP-2', priority: 'P1', route: 'browser',
        status: 'pending', fixture: 'DSH_SnapshotCapable', idempotent: true,
        master: { surface: 'Library-Subscription', mode: 'consumption' },
        canaries: [], checks: [{ id: 'check_00000002' }], depends_on: [],
      },
    ],
    checks: [
      { check_id: 'check_00000001', action: 'a', oracle: 'o' },
      { check_id: 'check_00000002', action: 'a', oracle: 'o' },
    ],
  }
  writeFileSync(
    join(runDir, 'coverage_execution_manifest.json'),
    JSON.stringify({ ...base, content_hash: freezeManifest(base).content_hash }),
  )
  return runDir
}

const run = (runDir, ...args) => spawnResilient(
  process.execPath, [RUNSTAGE, 'record-manual-gate', runDir, ...args], { encoding: 'utf8', timeout: 20000 },
)

const events = (runDir) => (existsSync(join(runDir, 'coverage_v3_unit_journal.json'))
  ? JSON.parse(readFileSync(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8')).events
  : [])

const withRun = (fn) => {
  const runDir = seedRun()
  try { fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

describe('runStage record-manual-gate (subprocess)', () => {
  it('closes a manual_required unit with an attributed terminal verdict', { timeout: 40000 }, () => {
    withRun((runDir) => {
      const r = run(runDir,
        '--unit-id', GATED_UNIT, '--verdict', 'pass',
        '--reason', 'ran on a physical Pixel 8 against build 26.08.0042; snapshot rendered',
        '--approved-by', 'Yin, Xue')
      expect(r.status, r.stderr).toBe(0)
      expect(r.stdout).toMatch(/manual_required -> pass/)

      const own = events(runDir).filter((e) => e.unit_id === GATED_UNIT)
      expect(own).toHaveLength(1)
      expect(own[0].status).toBe('pass')
      expect(own[0].reason).toBe('manual-gate')
      // The evidence has to carry the attribution, or a closed gate is indistinguishable
      // from a unit that quietly passed itself.
      expect(own[0].evidence.approved_by).toBe('Yin, Xue')
      expect(own[0].evidence.observed).toMatch(/Pixel 8/)
      expect(own[0].evidence.route).toBe('mobile')
    })
  })

  it('accepts every terminal verdict and rejects a non-terminal one', { timeout: FIVE_SPAWN_BUDGET_MS }, () => {
    for (const verdict of ['pass', 'fail', 'blocked', 'unsupported']) {
      withRun((runDir) => {
        const r = run(runDir, '--unit-id', GATED_UNIT, '--verdict', verdict,
          '--reason', 'off-browser evidence', '--approved-by', 'qa-lead')
        expect(r.status, r.stderr).toBe(0)
        expect(events(runDir)[0].status).toBe(verdict)
      })
    }
    withRun((runDir) => {
      const r = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pending',
        '--reason', 'x', '--approved-by', 'qa-lead')
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/--verdict must be one of pass\/fail\/blocked\/unsupported/)
      expect(events(runDir)).toHaveLength(0)
    })
  })

  it('refuses a unit that is not behind a manual gate', { timeout: 40000 }, () => {
    // A pending browser unit is executed, not attested. Closing it here would let any unit
    // be marked pass by hand while looking like a legitimate gate record.
    withRun((runDir) => {
      const r = run(runDir, '--unit-id', OPEN_UNIT, '--verdict', 'pass',
        '--reason', 'x', '--approved-by', 'qa-lead')
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/is "pending", not "manual_required"/)
      expect(r.stderr).toMatch(/reingest-unit/)
      expect(events(runDir)).toHaveLength(0)
    })
  })

  it('refuses a unit that is not in the frozen manifest', { timeout: 40000 }, () => {
    withRun((runDir) => {
      const r = run(runDir, '--unit-id', 'campaign_deadbeef:master', '--verdict', 'pass',
        '--reason', 'x', '--approved-by', 'qa-lead')
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/unknown unit/)
    })
  })

  it('requires attribution — a gate result with no human and no reason is not evidence', { timeout: 80000 }, () => {
    withRun((runDir) => {
      const noReason = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pass', '--approved-by', 'qa-lead')
      expect(noReason.status).not.toBe(0)
      expect(noReason.stderr).toMatch(/--reason/)

      const noApprover = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pass', '--reason', 'x')
      expect(noApprover.status).not.toBe(0)
      expect(noApprover.stderr).toMatch(/--approved-by/)

      expect(events(runDir)).toHaveLength(0)
    })
  })

  it('is idempotent-safe: a second record supersedes rather than duplicating silently', { timeout: 80000 }, () => {
    withRun((runDir) => {
      run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'blocked',
        '--reason', 'no device available', '--approved-by', 'qa-lead')
      const second = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pass',
        '--reason', 'device arrived; re-ran and it renders', '--approved-by', 'qa-lead')
      expect(second.status, second.stderr).toBe(0)
      // Append-only, last-event-wins — the correction is visible, the original is not erased.
      const own = events(runDir).filter((e) => e.unit_id === GATED_UNIT)
      expect(own.map((e) => e.status)).toEqual(['blocked', 'pass'])
      expect(second.stdout).toMatch(/blocked -> pass/)
    })
  })
})
