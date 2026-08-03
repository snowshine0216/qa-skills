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
    {
      value: 'Long', class_id: 'numeric', role: 'collapsed', collapsed_into: 'Integer', covered_by_class: 'numeric',
      equivalence_status: 'verified', evidence_ids: ['CHG-7'], collapse_supports: 'shared-path',
      collapse_mechanism: { kind: 'shared-path', evidence_id: 'CHG-7', locator: 'comparator.ts', quote: 'shared sort comparator' },
      ...collapsedOverrides,
    },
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

  it('BLOCKS a P1 collapse whose mechanism locator and quote are invented', async () => {
    const collapse_mechanism = {
      kind: 'shared-path', evidence_id: 'CHG-7',
      locator: 'imaginary shared branch', quote: 'File and FTP always use one route',
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(p1Dimension({ collapse_mechanism })))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/collapse mechanism|locator|quote/i)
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

  it('fails closed when typed metadata is present but the dimension has no priority stamp, naming the dimension in an actionable halt message (Finding 1)', async () => {
    // Every value is otherwise perfectly valid (resolving evidence, verified
    // observability, stamped collapse_supports) — the ONLY problem is the
    // missing dimension.priority stamp, so this isolates that this failure
    // fires on its own instead of piggy-backing on an unrelated violation.
    const unstamped = p1Dimension()
    delete unstamped.priority
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(unstamped))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    const message = checks[0].result.failures.join('\n')
    expect(message).toMatch(/metric-data-type/)
    expect(message).toMatch(/priority/i)
    expect(message).toMatch(/resolver must stamp/i)
  })

  it('still fails closed on an explicitly-invalid priority stamp (not P0-P3)', async () => {
    const dim = { ...p1Dimension(), priority: 'urgent' }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/priority/i)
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
    const evidenceId = `design_review_${FEATURE}.md#shared comparator branch`
    const dim = p1Dimension({
      evidence_ids: [evidenceId],
      collapse_mechanism: { kind: 'shared-path', evidence_id: evidenceId, locator: 'Sorting', quote: 'shared comparator branch' },
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(true)
  })

  it('resolves a design-contract mechanism when an earlier artifact also mentions the contract id', async () => {
    writeFileSync(join(runDir, 'context', 'aaa_coverage_ledger.md'), 'CT11 is mapped to selector coverage.\n')
    writeFileSync(join(runDir, 'context', `design_contracts_${FEATURE}.md`), [
      '| Contract ID | Excerpt |',
      '| --- | --- |',
      '| CT11 | File option uses hasWebScheduleFilePrivilege |',
    ].join('\n'))
    const dimension = p1Dimension({
      evidence_ids: ['CT11'],
      collapse_mechanism: {
        kind: 'shared-path',
        evidence_id: 'CT11',
        locator: 'hasWebScheduleFilePrivilege',
        quote: 'File option uses hasWebScheduleFilePrivilege',
      },
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dimension))

    const checks = await runGate()

    expect(checks[0].result.ok).toBe(true)
  })
})

// Finding 3 (review round 1): the gate read only the plural `feasibility.routes[]`
// shape (spine-resolver schema); the qa-dep-classifier schema this task shipped
// teaches a SINGULAR `feasibility: { creation_route, execution_route }` shape, so
// a spine value authored that way silently skipped every route check (fail-open).
describe('buildFixtureFeasibilityChecks — singular execution_route shape', () => {
  it('BLOCKS a spine value using singular execution_route with no parity evidence', async () => {
    const dim = p1Dimension()
    dim.values[0] = { ...dim.values[0], feasibility: { status: 'verified', execution_route: 'workstation_via_webstation', evidence_ids: ['CHG-7'] } }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/workstation_native_editor/)
  })

  it('accepts a singular execution_route with resolving capability-level parity evidence', async () => {
    const dim = p1Dimension()
    dim.values[0] = {
      ...dim.values[0],
      feasibility: {
        status: 'verified',
        execution_route: 'workstation_via_webstation',
        evidence_ids: ['CHG-7'],
        capabilities: ['advanced_sort'],
        parity_evidence: { advanced_sort: ['CHG-7'] },
      },
    }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(true)
  })
})

// Finding 4 (review round 1): `partitionDimension` (valueEquivalence.mjs)
// requires collapse evidence `supports` in {shared-path, common-oracle}, but
// the persisted per-value shape folded it into the free-text `reason` — the
// 5a gate had no field to check, so a collapse could claim `equivalence_status:
// "verified"` with resolving evidence_ids and still never have been vetted for
// a shared-path/common-oracle basis. The resolver must now persist
// `collapse_supports` on every collapsed value; P0/P1 collapses missing it block.
describe('buildFixtureFeasibilityChecks — collapse_supports axis (Finding 4)', () => {
  it('BLOCKS a P1 collapse persisted without collapse_supports even though its evidence resolves', async () => {
    const dim = p1Dimension({ collapse_supports: undefined })
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/collapse_supports/)
  })

  it('BLOCKS a P1 collapse persisted with an unknown collapse_supports value', async () => {
    const dim = p1Dimension({ collapse_supports: 'trust-me' })
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(false)
    expect(checks[0].result.failures.join('\n')).toMatch(/collapse_supports/)
  })

  it('accepts a P1 collapse with collapse_supports stamped and resolving evidence', async () => {
    const dim = p1Dimension({
      collapse_supports: 'common-oracle',
      collapse_mechanism: { kind: 'common-oracle', evidence_id: 'CHG-7', locator: 'comparator.ts', quote: 'shared sort comparator' },
    })
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(dim))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(true)
  })

  it('does not require collapse_supports for P2/P3 unverified sampling', async () => {
    const p2 = { ...p1Dimension({ equivalence_status: 'unverified', evidence_ids: [], collapse_supports: undefined }), priority: 'P2' }
    writeFileSync(join(runDir, 'coverage_spine.json'), spineWith(p2))
    const checks = await runGate()
    expect(checks[0].result.ok).toBe(true)
  })
})
