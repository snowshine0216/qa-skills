// Task 4 Step 5 policy layer: per-risk gate rows for context/risk_traceability_<KEY>.json
// ({risk_id, scenario_titles, coverage, reason}) plus deferred_coverage[] validation
// ({risk_id, estimated_cost, reason, approval_role, approved_by}). Policy
// (plan-constraints.md): P0/P1 direct coverage is mandatory and cannot be silently
// trimmed; P2/P3 may be partial/deferred only with an evidence-backed accepted-risk
// disposition and approval.
import { describe, it, expect } from 'vitest'
import {
  parseDeferredCoverage,
  evaluateRiskTraceabilityLedger,
} from '../../lib/risk/riskTraceabilityArtifact.mjs'

const p0Risk = Object.freeze({
  id: 'risk_1a2b3c4d',
  display_id: 'RISK-1',
  kind: 'state-transition',
  priority: 'P0',
  source_refs: ['jira_related_issues_BCIN-8337.md#outline-toggle'],
  preconditions: ['grid report open in outline mode'],
  transitions: ['uncheck the hierarchical sort checkbox'],
  boundaries: [],
  oracle: 'rows reorder into hierarchical sort order',
  coordinates: ['Library-Report/authoring'],
  evidence_status: 'available',
})

const p2Risk = Object.freeze({
  id: 'risk_5e6f7a8b',
  display_id: 'RISK-2',
  kind: 'boundary',
  priority: 'P2',
  source_refs: ['jira_issue_BCIN-8337.md#large-grid'],
  preconditions: [],
  transitions: [],
  boundaries: ['ten thousand row grid'],
  oracle: 'grid renders without truncation',
  coordinates: ['Library-Report/authoring'],
  evidence_status: 'available',
})

const directScenario = Object.freeze({
  title: 'Unchecked hierarchical checkbox in outline mode still applies hierarchical sort order',
  priority: 'P0',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_1a2b3c4d'],
  steps: [
    { action: 'Open the grid report in outline mode', expected: '' },
    { action: 'Uncheck the hierarchical sort checkbox in the sort editor', expected: '' },
    { action: 'Apply the sort and inspect the grid', expected: 'rows reorder into hierarchical sort order' },
  ],
})

const partialScenario = Object.freeze({
  title: 'Sort editor checkbox state persists after reopen',
  priority: 'P0',
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  risk_refs: ['risk_1a2b3c4d'],
  steps: [{ action: 'Save and reopen the sort editor', expected: 'checkbox state persists as checked' }],
})

const approvedDeferral = Object.freeze({
  risk_id: 'risk_5e6f7a8b',
  estimated_cost: '2 browser-units',
  reason: 'boundary canary exceeds remaining P2 budget; accepted-risk per capacity review',
  approval_role: 'planner maintainer',
  approved_by: 'qa-architect',
})

describe('parseDeferredCoverage', () => {
  it('reads deferred_coverage[] from the ledger JSON and defaults to []', () => {
    expect(parseDeferredCoverage({ deferred_coverage: [approvedDeferral] })).toEqual([approvedDeferral])
    expect(parseDeferredCoverage({})).toEqual([])
    expect(parseDeferredCoverage(null)).toEqual([])
  })
})

describe('evaluateRiskTraceabilityLedger — P0/P1 hard gate', () => {
  it('a direct P0 scenario passes and produces a direct artifact row', () => {
    const { rows, failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p0Risk], scenarios: [directScenario] })
    expect(failures).toEqual([])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ risk_id: 'risk_1a2b3c4d', coverage: 'direct', scenario_titles: [directScenario.title] })
    expect(rows[0].reason).toMatch(/direct via/)
  })

  it('a partial-only P0 risk is a blocking failure (partial is visible but does not satisfy P0/P1)', () => {
    const { rows, failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p0Risk], scenarios: [partialScenario] })
    expect(failures.join(' ')).toMatch(/P0/)
    expect(failures.join(' ')).toMatch(/direct/i)
    expect(rows[0].coverage).toBe('partial')
  })

  it('a P0 risk with no referencing scenario fails with coverage none', () => {
    const { rows, failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p0Risk], scenarios: [] })
    expect(failures.length).toBeGreaterThan(0)
    expect(rows[0].coverage).toBe('none')
  })

  it('a direct-but-unevidenced manual route P0 blocks with the manual-gate reason', () => {
    const manual = { ...directScenario, route: 'manual' }
    const { failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p0Risk], scenarios: [manual] })
    expect(failures.join(' ')).toMatch(/manual gate lacks evidence/i)
  })

  it('resolves scenario Risk refs through id_migrations', () => {
    const migratedRef = { ...directScenario, risk_refs: ['risk_00000001'] }
    const { rows, failures } = evaluateRiskTraceabilityLedger({
      riskVectors: [p0Risk],
      idMigrations: [{ from_id: 'risk_00000001', to_id: 'risk_1a2b3c4d', reason: 'semantic refinement' }],
      scenarios: [migratedRef],
    })
    expect(failures).toEqual([])
    expect(rows[0].coverage).toBe('direct')
  })

  it('flags a Risk refs id that resolves to no risk_vectors[] row', () => {
    const dangling = { ...directScenario, risk_refs: ['risk_deadbeef'] }
    const { failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p0Risk], scenarios: [dangling] })
    expect(failures.join(' ')).toMatch(/risk_deadbeef/)
  })
})

describe('evaluateRiskTraceabilityLedger — P2/P3 deferral policy', () => {
  it('an uncovered P2 risk with a complete approved deferral becomes coverage=deferred, no failure', () => {
    const { rows, failures } = evaluateRiskTraceabilityLedger({
      riskVectors: [p2Risk],
      deferredCoverage: [approvedDeferral],
      scenarios: [],
    })
    expect(failures).toEqual([])
    expect(rows[0].coverage).toBe('deferred')
    expect(rows[0].reason).toMatch(/qa-architect/)
  })

  it('an uncovered P2 risk with NO deferral entry is a failure (no silent trimming)', () => {
    const { failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p2Risk], scenarios: [] })
    expect(failures.join(' ')).toMatch(/deferred_coverage/)
    expect(failures.join(' ')).toMatch(/approval/i)
  })

  it('a deferral entry missing approved_by is rejected', () => {
    const incomplete = { ...approvedDeferral, approved_by: '' }
    const { failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p2Risk], deferredCoverage: [incomplete], scenarios: [] })
    expect(failures.join(' ')).toMatch(/approved_by/)
  })

  it('a deferral entry for a P0/P1 risk is rejected — P0/P1 cannot be silently trimmed', () => {
    const p0Deferral = { ...approvedDeferral, risk_id: 'risk_1a2b3c4d' }
    const { failures } = evaluateRiskTraceabilityLedger({
      riskVectors: [p0Risk],
      deferredCoverage: [p0Deferral],
      scenarios: [directScenario],
    })
    expect(failures.join(' ')).toMatch(/cannot be silently trimmed|P0\/P1/)
  })

  it('a deferral entry with an unknown risk_id is rejected', () => {
    const unknown = { ...approvedDeferral, risk_id: 'risk_deadbeef' }
    const { failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p2Risk], deferredCoverage: [unknown, approvedDeferral], scenarios: [] })
    expect(failures.join(' ')).toMatch(/risk_deadbeef/)
  })

  // Minor 2: a direct-but-unevidenced manual route on a NON-blocking (P2/P3)
  // risk with no approved deferral must surface the manual-gate reason, not
  // just the generic "no approved deferred_coverage[] entry" message.
  it('a direct-but-manual-unevidenced P2 risk with no deferral surfaces the manual-gate reason', () => {
    const p2ManualScenario = {
      title: 'Ten thousand row grid renders without truncation',
      priority: 'P2',
      matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
      risk_refs: ['risk_5e6f7a8b'],
      route: 'manual',
      steps: [{ action: 'Load a ten thousand row grid', expected: 'grid renders without truncation' }],
    }
    const { failures } = evaluateRiskTraceabilityLedger({ riskVectors: [p2Risk], scenarios: [p2ManualScenario] })
    expect(failures.join(' ')).toMatch(/manual gate lacks evidence/i)
  })
})
