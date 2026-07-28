import { describe, expect, it } from 'vitest'
import {
  buildUnsatisfiableReport,
  findUnsatisfiableRisks,
  renderUnsatisfiableFailure,
} from '../../lib/risk/unsatisfiableCoordinates.mjs'

// The pilot's four. Every one has a coordinate the ledger's own
// coordinate_universe classifies as evidence_named — real, testable surfaces
// that the spine's platform_matrix does not list — so no scenario can ever
// declare them, and phase 5a's risk-traceability gate can never be satisfied.
const PILOT_RISKS = [
  { id: 'risk_97326b8e', display_id: 'RISK-1', priority: 'P0', coordinates: ['IServer-Delivery'] },
  { id: 'risk_4146d92f', display_id: 'RISK-2', priority: 'P0', coordinates: ['REST-Subscription'] },
  { id: 'risk_19b216cd', display_id: 'RISK-22', priority: 'P1', coordinates: ['ReportEditor-Panel'] },
  { id: 'risk_63e43d4e', display_id: 'RISK-20', priority: 'P2', coordinates: ['Workstation-Subscription/authoring'] },
]

const DECLARABLE = ['Library-Subscription', 'Library-Subscription/authoring', 'Library-Subscription/consumption', 'Workstation-Subscription/consumption']

describe('findUnsatisfiableRisks', () => {
  it('flags every risk whose coordinates are all outside the declarable set', () => {
    const found = findUnsatisfiableRisks({ riskVectors: PILOT_RISKS, declarableCoordinates: DECLARABLE, deferredRiskIds: [] })
    expect(found.map((r) => r.display_id)).toEqual(['RISK-1', 'RISK-2', 'RISK-22', 'RISK-20'])
  })

  it('names the offending coordinate on each row, so the remedy is actionable', () => {
    const [first] = findUnsatisfiableRisks({ riskVectors: PILOT_RISKS, declarableCoordinates: DECLARABLE, deferredRiskIds: [] })
    expect(first.undeclarable_coordinates).toEqual(['IServer-Delivery'])
    expect(first.priority).toBe('P0')
  })

  // A risk with ONE declarable coordinate is satisfiable: a scenario can declare
  // that coordinate and cover it. Only an entirely-undeclarable risk is a deadlock.
  it('does not flag a risk that has at least one declarable coordinate', () => {
    const risks = [{ id: 'r1', display_id: 'RISK-9', priority: 'P0', coordinates: ['IServer-Delivery', 'Library-Subscription'] }]
    expect(findUnsatisfiableRisks({ riskVectors: risks, declarableCoordinates: DECLARABLE, deferredRiskIds: [] })).toEqual([])
  })

  it('matches a bare token against a declarable token/mode coordinate', () => {
    const risks = [{ id: 'r1', display_id: 'RISK-9', priority: 'P1', coordinates: ['Library-Subscription'] }]
    expect(findUnsatisfiableRisks({ riskVectors: risks, declarableCoordinates: ['Library-Subscription/authoring'], deferredRiskIds: [] })).toEqual([])
  })

  it('does NOT match a token/mode risk against a bare declarable token — the mode is the point', () => {
    const risks = [{ id: 'r1', display_id: 'RISK-9', priority: 'P2', coordinates: ['Workstation-Subscription/authoring'] }]
    const found = findUnsatisfiableRisks({ riskVectors: risks, declarableCoordinates: ['Workstation-Subscription/consumption'], deferredRiskIds: [] })
    expect(found).toHaveLength(1)
  })

  // The operator's signed escape hatch. RISK-20's spine is CORRECT that
  // Workstation authoring is unconfirmed; the remedy there is a deferral with an
  // approval, not a fabricated platform_matrix entry.
  it('excuses a risk that carries an approved deferred_coverage entry', () => {
    const found = findUnsatisfiableRisks({
      riskVectors: PILOT_RISKS, declarableCoordinates: DECLARABLE, deferredRiskIds: ['risk_63e43d4e'],
    })
    expect(found.map((r) => r.display_id)).toEqual(['RISK-1', 'RISK-2', 'RISK-22'])
  })

  it('is empty for a run with no risk vectors', () => {
    expect(findUnsatisfiableRisks({ riskVectors: [], declarableCoordinates: DECLARABLE, deferredRiskIds: [] })).toEqual([])
  })

  it('treats a risk with no coordinates at all as satisfiable — that is a different gate', () => {
    const risks = [{ id: 'r1', display_id: 'RISK-9', priority: 'P0', coordinates: [] }]
    expect(findUnsatisfiableRisks({ riskVectors: risks, declarableCoordinates: DECLARABLE, deferredRiskIds: [] })).toEqual([])
  })

  // Legacy-inert, matching the phase-3 gate's own rule. A run with no spine (or a
  // spine with no platform_matrix) has no declarable set to check against, and
  // calling every coordinate undeclarable there would fail every pre-phase-2.5
  // run for a constraint that does not apply to it.
  // reconcileRiskVectorIds recomputes SEMANTIC ids every phase-3 round, so a
  // deferral written against yesterday's id points at a row that no longer
  // carries it. Every other consumer resolves through id_migrations; a check
  // that did not would silently ignore a real, signed approval and re-halt the
  // run the operator just unblocked. Caught by replaying the pilot's RISK-20.
  it('resolves a deferral written against a migrated risk id', () => {
    const found = findUnsatisfiableRisks({
      riskVectors: PILOT_RISKS,
      declarableCoordinates: DECLARABLE,
      deferredRiskIds: ['risk_OLDID'],
      idMigrations: [{ from_id: 'risk_OLDID', to_id: 'risk_63e43d4e' }],
    })
    expect(found.map((r) => r.display_id)).not.toContain('RISK-20')
  })

  it('still honours a deferral written against the current id when migrations exist', () => {
    const found = findUnsatisfiableRisks({
      riskVectors: PILOT_RISKS,
      declarableCoordinates: DECLARABLE,
      deferredRiskIds: ['risk_63e43d4e'],
      idMigrations: [{ from_id: 'risk_SOMETHINGELSE', to_id: 'risk_97326b8e' }],
    })
    expect(found.map((r) => r.display_id)).not.toContain('RISK-20')
  })

  it('is inert when there is no declarable set at all', () => {
    expect(findUnsatisfiableRisks({ riskVectors: PILOT_RISKS, declarableCoordinates: [], deferredRiskIds: [] })).toEqual([])
    expect(findUnsatisfiableRisks({ riskVectors: PILOT_RISKS, declarableCoordinates: undefined, deferredRiskIds: [] })).toEqual([])
  })
})

describe('buildUnsatisfiableReport', () => {
  const report = buildUnsatisfiableReport({
    featureId: 'BCIN-8194',
    rows: findUnsatisfiableRisks({ riskVectors: PILOT_RISKS, declarableCoordinates: DECLARABLE, deferredRiskIds: [] }),
    declarableCoordinates: DECLARABLE,
  })

  it('records the declarable set, so a reader can see what the spine DOES allow', () => {
    expect(report.declarable_coordinates).toEqual(DECLARABLE)
  })

  it('always offers the platform_matrix remedy, which is legal at every priority', () => {
    for (const row of report.risks) {
      expect(row.remedies).toHaveLength(2)
      expect(row.remedies[0]).toContain('platform_matrix')
    }
  })

  it('offers --defer-risk only where deferral is legal, and says why when it is not', () => {
    for (const row of report.risks) {
      if (row.deferrable) {
        expect(row.remedies[1]).toContain('--defer-risk')
        expect(row.remedies[1]).toContain('operator signature')
      } else {
        expect(row.remedies[1]).toContain('NOT available')
        expect(row.remedies[1]).toContain('mandatory')
      }
    }
  })

  // P0/P1 coverage is mandatory and cannot be deferred at all — offering the
  // deferral as an equal option there would be advising a rule violation.
  it('marks the deferral unavailable for a P0/P1 risk', () => {
    const p0 = report.risks.find((r) => r.display_id === 'RISK-1')
    const p2 = report.risks.find((r) => r.display_id === 'RISK-20')
    expect(p0.deferrable).toBe(false)
    expect(p2.deferrable).toBe(true)
  })

  it('is JSON-serializable — it is written to context/ for the operator to act on', () => {
    expect(JSON.parse(JSON.stringify(report))).toEqual(report)
  })
})

describe('renderUnsatisfiableFailure', () => {
  const rows = findUnsatisfiableRisks({ riskVectors: PILOT_RISKS, declarableCoordinates: DECLARABLE, deferredRiskIds: [] })
  const text = renderUnsatisfiableFailure({ featureId: 'BCIN-8194', rows, reportPath: 'context/unsatisfiable_risk_coordinates_BCIN-8194.json' })

  it('names every unsatisfiable risk and its coordinate', () => {
    for (const label of ['RISK-1', 'IServer-Delivery', 'RISK-20', 'Workstation-Subscription/authoring']) {
      expect(text).toContain(label)
    }
  })

  it('points at the machine-readable remedy file', () => {
    expect(text).toContain('unsatisfiable_risk_coordinates_BCIN-8194.json')
  })

  // Failing here costs ONE ~250K phase-3 round. The same defect discovered at
  // phase 5a cost the pilot two rounds and would have burned three more to the cap.
  it('explains that phase 5a could never clear this, so the operator does not just --resume', () => {
    expect(text).toMatch(/phase 5a/i)
    expect(text).toMatch(/no scenario can declare|cannot be satisfied|never/i)
  })
})
