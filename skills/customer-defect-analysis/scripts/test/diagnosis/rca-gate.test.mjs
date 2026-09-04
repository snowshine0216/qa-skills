import { describe, expect, it } from 'vitest'
import { decideDiagnosis } from '../../lib/diagnosis/rca-gate.mjs'

const runtimeEvidence = {
  hooksInstalledAt: 1,
  action: { id: 'action-1', startedAt: 2, completedAt: 3 },
  network: [{ actionId: 'action-1', timestamp: 2, method: 'POST', url: '/api/run', status: 200 }],
  consoleEvents: [{ actionId: 'action-1', timestamp: 3, level: 'error', message: 'failed', source: null, stack: null }],
  networkArtifact: 'analysis/network/captures.json',
  consoleArtifact: 'analysis/console/events.json',
}

function dimension(id, { verdict = 'match', observed = 'Iconic KPI with Date trend' } = {}) {
  return { id, loadBearing: true, verdict, observed, evidence: ['inhouse/repro.png'] }
}

function equivalentRecord() {
  return {
    schemaVersion: 1,
    comparedTo: 'customer-complaint-contract',
    dimensions: [
      dimension('vizType'),
      dimension('slots', { observed: 'Cost, Profit, Date trend' }),
      dimension('filtersAndParameters', { observed: 'Customer-applied date range and hotel filters' }),
      dimension('target', { observed: 'Information window for the Iconic KPI' }),
      dimension('customerSymptom', { observed: 'Information window opens with no data' }),
    ],
    outcome: 'equivalent',
  }
}

function nearbySplitRecord() {
  return {
    ...equivalentRecord(),
    dimensions: [
      dimension('vizType', { verdict: 'mismatch', observed: 'metric-only KPI' }),
      dimension('slots', { verdict: 'mismatch', observed: 'Cost, Profit, empty trend' }),
      dimension('filtersAndParameters', { observed: 'Customer-applied date range and hotel filters' }),
      dimension('target', { observed: 'Information window for the Iconic KPI' }),
      dimension('customerSymptom', { verdict: 'mismatch', observed: 'target-does-not-open: window never opens' }),
    ],
    outcome: 'nearby-split',
  }
}

function nearbySplit11479Record() {
  return {
    schemaVersion: 2,
    comparedTo: 'customer-complaint-contract',
    dimensions: [
      dimension('vizType', { observed: 'Transactional grid in the Transaction Conditions editor' }),
      dimension('slots', { observed: 'empty editor slots' }),
      dimension('filtersAndParameters', { observed: 'Required Filter On lists only Advanced Expression' }),
      dimension('target', { observed: 'Transaction Conditions configuration editor' }),
      dimension('customerSymptom', { observed: 'Required Filter On lists only Advanced Expression' }),
      dimension('surface', { verdict: 'mismatch', observed: 'consumption Presentation-mode Submit' }),
      dimension('objectKind', { verdict: 'mismatch', observed: 'field-group Approval Comments' }),
    ],
    outcome: 'nearby-split',
  }
}

describe('diagnosis-only RCA gate', () => {
  it('starts diagnosis only after a confirmed successful in-house reproduction', () => {
    expect(decideDiagnosis({
      mode: 'reproduce-and-diagnose',
      inhouseStatus: 'reproduced-confirmed',
      runtimeEvidence,
      reproductionEquivalence: equivalentRecord(),
    }))
      .toEqual({ start: true, mode: 'diagnosis-only' })
  })

  it.each(['artifact-only', 'reproduce-and-diagnose'])('does not start diagnosis without confirmation', (mode) => {
    expect(decideDiagnosis({ mode, inhouseStatus: 'not-reproduced' }).start).toBe(false)
  })

  it('does not start diagnosis without valid correlated runtime artifacts', () => {
    expect(decideDiagnosis({
      mode: 'reproduce-and-diagnose', inhouseStatus: 'reproduced-confirmed', runtimeEvidence: { valid: false },
    }).start).toBe(false)
  })

  it('does not start diagnosis for reproduced-confirmed nearby-split', () => {
    expect(decideDiagnosis({
      mode: 'reproduce-and-diagnose',
      inhouseStatus: 'reproduced-confirmed',
      runtimeEvidence,
      reproductionEquivalence: nearbySplitRecord(),
    }))
      .toEqual({ start: false, mode: 'not-started' })
  })

  it('does not start diagnosis for a 11479-shaped v2 surface and objectKind nearby-split', () => {
    expect(decideDiagnosis({
      mode: 'reproduce-and-diagnose',
      inhouseStatus: 'reproduced-confirmed',
      runtimeEvidence,
      reproductionEquivalence: nearbySplit11479Record(),
    }))
      .toEqual({ start: false, mode: 'not-started' })
  })

  it('still starts diagnosis when equivalence is valid and runtime artifacts remain correlated', () => {
    expect(decideDiagnosis({
      mode: 'reproduce-and-diagnose',
      inhouseStatus: 'reproduced-confirmed',
      runtimeEvidence,
      reproductionEquivalence: equivalentRecord(),
    }))
      .toEqual({ start: true, mode: 'diagnosis-only' })
  })
})
