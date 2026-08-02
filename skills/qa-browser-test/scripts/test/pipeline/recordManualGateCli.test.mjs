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
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'

// Budgets below are RUNTIME-MEASURED, not read off the source: an instrumented
// full-suite run recorded the spawns each test actually makes, which is the only
// way to count children reached through a helper or inside a loop. Each is
// sum(spawns x MAX_ATTEMPTS x that spawn's timeout) + SETUP_HEADROOM_MS — the rule
// test-support/spawnResilient.mjs states and lib/spawnTimeoutBudget.mjs enforces,
// now including spawns reached through a helper and repeated by a loop.
//
// 5 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const FIVE_SPAWN_BUDGET_MS = 205000
// 2 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const TWO_SPAWN_BUDGET_MS = 85000

const RUNSTAGE = resolve(dirname(fileURLToPath(import.meta.url)), '../../lib/pipeline/runStage.mjs')
const GATED_UNIT = 'campaign_00000001:master'
const OPEN_UNIT = 'campaign_00000002:master'

// Two units: one frozen `manual_required` behind a mobile route (the gate), one ordinary
// pending browser unit (which must NOT be closeable this way).
function seedRun(manualGates = [], schemaVersion = manualGates.length > 0 ? 3 : null) {
  const runDir = mkdtempSync(join(tmpdir(), 'record-manual-gate-'))
  const base = {
    coverage_contract_version: 3,
    execution_contract_schema_version: schemaVersion,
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
    manual_gates: manualGates,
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
  it('validates typed evidence against run-local artifact files before closing', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const schema = {
      evidence_schema_version: '3.0.0', schema_id: 'mobile-1', route_id: 'mobile-route-1', scope: 'mobile',
      summary: 'Device evidence required to close this mobile campaign gate.',
      required_fields: [
        { name: 'operator', type: 'string', required: true },
        { name: 'captured_at', type: 'string', required: true, format: 'date-time' },
        { name: 'result', type: 'string', required: true, enum: ['pass', 'fail', 'blocked'] },
      ],
      required_artifacts: [{ id: 'observable', kind: 'screenshot', required: true, artifact_ref_required: true, redaction_profile: 'strict' }],
      required_assertions: [{ name: 'renders', evaluator: 'manual', required: true }],
      redaction_rules: [{ field: 'credentials', action: 'redact', proof_required: true }],
    }
    const runDir = seedRun([{ campaign_id: 'campaign_00000001', route: 'mobile', owner: 'qa-lead', evidence_schema: schema }])
    try {
      mkdirSync(join(runDir, 'evidence'))
      writeFileSync(join(runDir, 'evidence', 'observable.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      writeFileSync(join(runDir, 'evidence', 'redaction.log'), 'verified')
      writeFileSync(join(runDir, 'evidence', 'manual.json'), JSON.stringify({
        fields: { operator: 'qa-lead', captured_at: '2026-08-02T10:00:00Z', result: 'pass' },
        artifacts: [{ id: 'observable', kind: 'screenshot', artifact_ref: 'evidence/observable.png' }],
        assertions: [{ name: 'renders', result: 'pass' }],
        redaction_proofs: [{ field: 'credentials', verified: true, artifact_ref: 'evidence/redaction.log' }],
      }))
      const invalid = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pass', '--reason', 'device rendered',
        '--approved-by', 'qa-lead', '--evidence-file', 'evidence/manual.json')
      expect(invalid.status).not.toBe(0)
      expect(invalid.stderr).toContain('not a structurally valid PNG or JPEG')

      writeFileSync(
        join(runDir, 'evidence', 'observable.png'),
        Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
      )
      const result = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pass', '--reason', 'device rendered',
        '--approved-by', 'qa-lead', '--evidence-file', 'evidence/manual.json')

      expect(result.status, result.stderr).toBe(0)
      expect(events(runDir)[0].evidence.artifacts.map((artifact) => artifact.artifact_ref))
        .toEqual(['evidence/observable.png', 'evidence/redaction.log'])
      expect(events(runDir)[0].evidence.artifacts.every((artifact) => /^[0-9a-f]{64}$/.test(artifact.sha256))).toBe(true)
      expect(events(runDir)[0].evidence.submission).toEqual(expect.objectContaining({
        artifact_ref: 'evidence/manual.json',
        kind: 'evidence-submission',
        sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        size: expect.any(Number),
      }))
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('refuses typed evidence whose referenced artifact is missing', { timeout: 45000 }, () => {
    const runDir = seedRun([{
      campaign_id: 'campaign_00000001', route: 'mobile', owner: 'qa-lead',
      evidence_schema: { evidence_schema_version: '3.0.0' },
    }])
    try {
      const result = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pass', '--reason', 'x',
        '--approved-by', 'qa-lead')
      expect(result.status).not.toBe(0)
      expect(result.stderr).toMatch(/--evidence-file/)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('refuses schema-v3 manifests whose typed gate metadata is missing', { timeout: 45000 }, () => {
    const runDir = seedRun([], 3)
    try {
      const result = run(runDir, '--unit-id', GATED_UNIT, '--verdict', 'pass', '--reason', 'x',
        '--approved-by', 'qa-lead')
      expect(result.status).not.toBe(0)
      expect(result.stderr).toMatch(/requires a matching typed manual gate/)
    } finally { rmSync(runDir, { recursive: true, force: true }) }
  })

  it('closes a manual_required unit with an attributed terminal verdict', { timeout: 45000 }, () => {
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

  it('refuses a unit that is not behind a manual gate', { timeout: 45000 }, () => {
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

  it('refuses a unit that is not in the frozen manifest', { timeout: 45000 }, () => {
    withRun((runDir) => {
      const r = run(runDir, '--unit-id', 'campaign_deadbeef:master', '--verdict', 'pass',
        '--reason', 'x', '--approved-by', 'qa-lead')
      expect(r.status).not.toBe(0)
      expect(r.stderr).toMatch(/unknown unit/)
    })
  })

  it('requires attribution — a gate result with no human and no reason is not evidence', { timeout: 85000 }, () => {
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

  it('is idempotent-safe: a second record supersedes rather than duplicating silently', { timeout: 85000 }, () => {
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
