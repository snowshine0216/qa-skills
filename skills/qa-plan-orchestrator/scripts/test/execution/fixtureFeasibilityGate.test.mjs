// Task 5 Step 5 wiring + the Task 4B MANDATORY HANDOFF: the phase-5a fixture
// gate must pass the run's frozen evidence inventory (built from the run dir's
// context artifacts — the same pattern phase3RiskGate uses) into the
// value-equivalence validation, so a P0/P1 evidence-free collapse actually
// BLOCKS at 5a acceptance while P2/P3 unverified sampling stays visible but
// non-blocking. Legacy spines (bare string values, no typed metadata) are inert.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildFixtureFeasibilityChecks } from '../../lib/postValidate/fixtureFeasibilityGate.mjs'

const FEATURE = 'TEST-FIXGATE'
const TRACEABILITY = [
  '## Change Impact Inventory',
  '',
  '| change_id | files | risk |',
  '| --- | --- | --- |',
  '| CHG-7 | comparator.ts | shared sort comparator |',
  '',
].join('\n')

let runDir
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'fixgate-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `github_traceability_${FEATURE}.md`), TRACEABILITY)
})
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

const spineWith = (dimension) => JSON.stringify({ dimensions: [dimension] }, null, 2)

const p1Dimension = (collapsedOverrides = {}) => ({
  id: 'metric-data-type',
  priority: 'P1',
  values: [
    { value: 'Integer', class_id: 'numeric', role: 'representative', authorable: true, equivalence_status: 'verified', observability: { status: 'verified', oracle_kind: 'order_delta', required_probe: 'distinct_values', threshold: 2, preflight_evidence_ref: 'fixture-probe/CHK-12' } },
    { value: 'Long', class_id: 'numeric', role: 'collapsed', collapsed_into: 'Integer', covered_by_class: 'numeric', equivalence_status: 'verified', evidence_ids: ['CHG-7'], ...collapsedOverrides },
  ],
})

async function runGate() {
  return buildFixtureFeasibilityChecks({ featureId: FEATURE, runDir, phaseId: 'phase5a' })
}

describe('buildFixtureFeasibilityChecks — Task 4B value-equivalence handoff', () => {
  it('is inert for a legacy spine with bare string values', async () => {
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith({ id: 'legacy', values: ['A', 'B'] }))
    expect(await runGate()).toEqual([])
  })

  it('is inert when the run has no coverage_spine.json at all', async () => {
    expect(await runGate()).toEqual([])
  })

  it('accepts a P1 collapse whose evidence resolves against the frozen inventory', async () => {
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(p1Dimension()))
    const checks = await runGate()
    expect(checks).toHaveLength(1)
    expect(checks[0].result.ok).toBe(true)
  })

  it('BLOCKS a P0/P1 collapse whose evidence does not resolve against the frozen inventory', async () => {
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(p1Dimension({ evidence_ids: ['CHG-99'] })))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/frozen evidence inventory/i)
  })

  it('BLOCKS a P0/P1 free-text evidence citation (never resolvable)', async () => {
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(p1Dimension({ evidence_ids: ['same comparator, trust me'] })))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
  })

  it('BLOCKS unresolved P0/P1 equivalence (unverified status)', async () => {
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(p1Dimension({ equivalence_status: 'unverified', evidence_ids: [] })))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/unresolved|unverified/i)
  })

  it('keeps P2/P3 unverified sampling visible but non-blocking', async () => {
    const p2 = { ...p1Dimension({ equivalence_status: 'unverified', evidence_ids: [] }), priority: 'P2' }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(p2))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(true)
    expect(checks[0].result.warnings.length).toBeGreaterThan(0)
  })

  it('fails closed when typed metadata is present but the dimension has no priority stamp', async () => {
    const unstamped = { ...p1Dimension({ evidence_ids: ['CHG-99'] }) }
    delete unstamped.priority
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(unstamped))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
  })
})

describe('buildFixtureFeasibilityChecks — feasibility and observability gates', () => {
  it('BLOCKS a P0/P1 value with false/unverified typed preflight', async () => {
    const dim = p1Dimension()
    dim.values[0] = { ...dim.values[0], observability: { status: 'unverified', oracle_kind: 'order_delta', required_probe: 'distinct_values', threshold: 2, preflight_evidence_ref: 'fixture-probe/CHK-12' } }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/preflight/i)
  })

  it('BLOCKS a P0/P1 verified feasibility declaration with no resolvable evidence', async () => {
    const dim = p1Dimension()
    dim.values[0] = { ...dim.values[0], feasibility: { status: 'verified', routes: ['browser'], evidence_ids: [] } }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/evidence/i)
  })

  it('accepts a P1 feasibility declaration whose evidence resolves (change id from context)', async () => {
    const dim = p1Dimension()
    dim.values[0] = { ...dim.values[0], feasibility: { status: 'verified', routes: ['browser'], evidence_ids: ['CHG-7'] } }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(true)
  })

  it('resolves artifact#fragment evidence against context artifact contents', async () => {
    writeFileSync(join(runDir, 'context', `design_review_${FEATURE}.md`), '## Sorting\nshared comparator branch for numeric types\n')
    const dim = p1Dimension({ evidence_ids: [`design_review_${FEATURE}.md#shared comparator branch`] })
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(true)
  })
})
