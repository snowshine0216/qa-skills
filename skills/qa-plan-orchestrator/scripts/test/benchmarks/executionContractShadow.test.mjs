// Task 8 Step 9 (TDD): the Milestone-B four-feature OFFLINE shadow gate.
// Builds legacy (v2) and v3 schedules from committed frozen plan snapshots
// WITHOUT dispatching any browser work, reusing the Task 6 producer and Task 7
// consumer machinery — no new scheduling logic. Missing snapshots are reported
// honestly (red) rather than fabricated.
import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  partitionScenarios,
  evaluateShadowFeature,
  buildShadowGates,
} from '../../../benchmarks/execution-contract-shadow/lib/shadowEval.mjs'
import { FIXTURE_ROOT } from '../../../benchmarks/defect-recall/lib/corpus.mjs'

const SYNTHETIC_PLAN = [
  'QA Plan',
  '- Core',
  '    - Sorting',
  '        - <P1> Sort applies across data types',
  '            - Applies to: Library-Report/authoring; Library-Report/consumption',
  '            - Iterates: data-type = Integer; Big Decimal',
  '                - Open RPT_SortFixture and apply the metric sort',
  '                    - Rows reorder in ascending order',
  '        - <P2> Sort survives reopen',
  '            - Applies to: Library-Report/authoring',
  '                - Open RPT_SortFixture, apply the sort, save and reopen',
  '                    - The saved sort persists',
  '        - <P1> Orphan without coordinates or fixture',
  '                - Do something unanchored',
  '                    - Something happens',
].join('\n')

describe('partitionScenarios (offline snapshot adapter)', () => {
  it('includes scenarios with declared coordinates and excludes v3-unbuildable ones with reasons', async () => {
    const { parseQaPlan } = await import('../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs')
    const parsed = parseQaPlan(SYNTHETIC_PLAN)
    const { included, excluded, fixtures } = partitionScenarios(SYNTHETIC_PLAN, parsed.scenarios)
    expect(included.map((s) => s.title)).toEqual([
      'Sort applies across data types',
      'Sort survives reopen',
    ])
    expect(excluded).toHaveLength(1)
    expect(excluded[0].title).toMatch(/Orphan/)
    expect(excluded[0].reason).toMatch(/coordinates|fixture/i)
    expect(fixtures.some((f) => f.name === 'RPT_SortFixture')).toBe(true)
  })

  it('recognizes dashboard/group/application fixture identifiers used by non-report plans', async () => {
    const { parseQaPlan } = await import('../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs')
    const plan = [
      'QA Plan', '- Core', '    - Dashboard',
      '        - <P1> Copy a dashboard group',
      '            - Applies to: Library-Dashboard/authoring',
      '                - Open DB_GROUP_SOURCE_01 and copy GRP_SALES_BOUND_01',
      '                    - The group is copied once',
    ].join('\n')
    const result = partitionScenarios(plan, parseQaPlan(plan).scenarios)
    expect(result.excluded).toEqual([])
    expect(result.fixtures.map((fixture) => fixture.name)).toContain('DB_GROUP_SOURCE_01')
  })
})

describe('evaluateShadowFeature (synthetic plan)', () => {
  it('builds both schedules, validates the sidecar, and keeps legacy execution in shadow', async () => {
    const result = await evaluateShadowFeature({ featureKey: 'SYN-1', planText: SYNTHETIC_PLAN })
    expect(result.snapshotPresent).toBe(true)
    expect(result.sidecarValid).toBe(true)
    expect(result.sidecarFailures).toEqual([])
    expect(result.shadowExecute).toBe('legacy')
    expect(result.legacy.units).toBeGreaterThan(0)
    expect(result.v3.units).toBeGreaterThan(0)
    expect(result.checksMapOnce).toBe(true)
  })

  it('proves mandatory canaries unlock only after a simulated master pass', async () => {
    const result = await evaluateShadowFeature({ featureKey: 'SYN-1', planText: SYNTHETIC_PLAN })
    const sim = result.canarySim
    expect(sim.mandatoryCanaries).toBeGreaterThan(0)
    expect(sim.canariesRunnableBeforeMasterPass).toBe(0)
    expect(sim.activatedByMasterPass).toBeGreaterThan(0)
    expect(sim.activatedAllMandatory).toBe(true)
    expect(sim.canaryRunnableAfterMasterPass).toBe(true)
    expect(sim.masterFailActivatesCanary).toBe(false)
  })

  it('fails closed on invalid and digest-mismatched sidecars', async () => {
    const result = await evaluateShadowFeature({ featureKey: 'SYN-1', planText: SYNTHETIC_PLAN })
    expect(result.failClosed.invalidSidecarCode).toBe('EXECUTION_CONTRACT_INVALID')
    expect(result.failClosed.digestMismatchCode).toBe('EXECUTION_CONTRACT_DIGEST_MISMATCH')
  })

  it('computes amplification and fixture-block metrics from the one journal', async () => {
    const result = await evaluateShadowFeature({ featureKey: 'SYN-1', planText: SYNTHETIC_PLAN })
    expect(result.metrics.initialAmplification).not.toBeNull()
    expect(result.metrics.realizedAmplification).not.toBeNull()
    expect(result.metrics.p0p1FixtureBlockRate).toBe(0)
    expect(result.metrics.totalFixtureBlockRate).toBe(0)
  })

  it('reports a missing snapshot honestly instead of fabricating one', async () => {
    const result = await evaluateShadowFeature({ featureKey: 'MISSING-1', planText: null })
    expect(result.snapshotPresent).toBe(false)
    expect(result.sidecarValid).toBe(false)
  })
})

describe('buildShadowGates', () => {
  it('a missing snapshot fails that feature gates without hiding the others', async () => {
    const present = await evaluateShadowFeature({ featureKey: 'SYN-1', planText: SYNTHETIC_PLAN })
    const missing = await evaluateShadowFeature({ featureKey: 'MISSING-1', planText: null })
    const gates = buildShadowGates([
      { featureKey: 'SYN-1', result: present },
      { featureKey: 'MISSING-1', result: missing },
    ])
    expect(gates.syn1_snapshot_present.ok).toBe(true)
    expect(gates.missing1_snapshot_present.ok).toBe(false)
    expect(gates.syn1_sidecar_valid.ok).toBe(true)
    expect(gates.syn1_shadow_keeps_legacy.ok).toBe(true)
    expect(gates.missing1_sidecar_valid.ok).toBe(false)
    expect(Object.values(gates).every((row) => 'ok' in row && 'value' in row && 'threshold' in row)).toBe(true)
  })
})

describe('committed BCIN-8337 snapshot (real fixture, offline)', () => {
  it('the frozen trial-1 snapshot round-trips producer -> shadow consumer', async () => {
    const planText = await readFile(
      join(FIXTURE_ROOT, 'BCIN-8337', 'trials', 'trial-1', 'qa_plan_final.md'),
      'utf8',
    )
    const result = await evaluateShadowFeature({ featureKey: 'BCIN-8337', planText })
    expect(result.sidecarValid, result.sidecarFailures.join('; ')).toBe(true)
    expect(result.shadowExecute).toBe('legacy')
    expect(result.checksMapOnce).toBe(true)
    expect(result.metrics.initialAmplification).toBeLessThanOrEqual(1.5)
  })

  // The BCIN-8194 routing fix, checked against a DIFFERENT feature's frozen plan. This
  // snapshot carries a P1 `Android-Dashboard/consumption` scenario and a `Developer-Report`
  // one; before the fix both were silently `route: browser`, so this plan had the same latent
  // defect that cost BCIN-8194 nine undispatchable units and two gate waivers. The frozen
  // bytes are unchanged — only what the builder derives from them is.
  it('gates the non-browser coordinates its frozen bytes have always contained', async () => {
    const planText = await readFile(
      join(FIXTURE_ROOT, 'BCIN-8337', 'trials', 'trial-1', 'qa_plan_final.md'),
      'utf8',
    )
    const { routes } = await evaluateShadowFeature({ featureKey: 'BCIN-8337', planText })
    const routeOf = (platform) => routes
      .filter((r) => r.surface.startsWith(`${platform}-`))
      .map((r) => r.route)
    expect(routeOf('Android')).toEqual(['mobile'])
    expect(routeOf('Developer')).toEqual(['manual'])
    expect(routes.filter((r) => r.surface.startsWith('Library-')).every((r) => r.route === 'browser')).toBe(true)
    for (const row of routes.filter((r) => r.route !== 'browser')) {
      expect(row.status).toBe('manual_required')
    }
  })
})
