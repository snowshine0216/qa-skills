// Task 5 Step 1: typed observability replaces `observable: true`. The contract
// rejects degenerate representatives (constant-valued columns, single-row
// ordering shapes, no-op axes fail their typed preflight), requires a
// distinct_values probe (>= 2) plus preflight_evidence_ref for order oracles,
// blocks P0/P1 on false/unverified preflight, and attempts an authorable
// observable representative substitution (reusing valueEquivalence machinery)
// before manual escalation.
import { describe, it, expect } from 'vitest'
import {
  OBSERVABILITY_STATUSES,
  collectObservabilityErrors,
  evaluatePreflight,
  isObservabilityBlocking,
  planObservableSubstitution,
  resolveObservableSubstitutions,
} from '../../lib/execution/observabilityContract.mjs'

const orderObs = {
  status: 'verified',
  oracle_kind: 'order_delta',
  required_probe: 'distinct_values',
  threshold: 2,
  preflight_evidence_ref: 'fixture-probe/CHK-12',
}

describe('typed observability shape', () => {
  it('exposes the exact status vocabulary', () => {
    expect([...OBSERVABILITY_STATUSES]).toEqual(['verified', 'unverified', 'failed'])
  })

  it('accepts a complete order_delta contract', () => {
    expect(collectObservabilityErrors(orderObs)).toEqual([])
  })

  it('rejects the legacy observable:true shape (unknown status)', () => {
    expect(collectObservabilityErrors({ observable: true }).length).toBeGreaterThan(0)
  })

  it('order_delta requires a distinct_values probe', () => {
    const errors = collectObservabilityErrors({ ...orderObs, required_probe: 'row_count' })
    expect(errors.some((e) => /distinct_values/.test(e))).toBe(true)
  })

  it('order_delta requires at least two distinct values', () => {
    const errors = collectObservabilityErrors({ ...orderObs, threshold: 1 })
    expect(errors.some((e) => /2|two/i.test(e))).toBe(true)
  })

  it('order_delta requires a preflight_evidence_ref', () => {
    const errors = collectObservabilityErrors({ ...orderObs, preflight_evidence_ref: '' })
    expect(errors.some((e) => /preflight_evidence_ref/.test(e))).toBe(true)
  })

  it('a verified status requires a preflight_evidence_ref for any oracle kind', () => {
    const errors = collectObservabilityErrors({ status: 'verified', oracle_kind: 'membership', required_probe: 'row_count', threshold: 1 })
    expect(errors.some((e) => /preflight_evidence_ref/.test(e))).toBe(true)
  })
})

describe('degenerate representatives fail their typed preflight', () => {
  it('a constant-valued column fails an order preflight', () => {
    const result = evaluatePreflight(orderObs, { distinct_values: 1, row_count: 50 })
    expect(result.status).toBe('failed')
    expect(result.reason).toMatch(/constant/i)
  })

  it('a single-row ordering shape fails an order preflight', () => {
    const result = evaluatePreflight(orderObs, { distinct_values: 5, row_count: 1 })
    expect(result.status).toBe('failed')
    expect(result.reason).toMatch(/single-row/i)
  })

  it('a no-op axis fails its typed preflight', () => {
    const axisObs = { status: 'unverified', oracle_kind: 'axis_effect', required_probe: 'axis_effect', threshold: 1, preflight_evidence_ref: 'probe/ax-1' }
    const result = evaluatePreflight(axisObs, { axis_effect: false })
    expect(result.status).toBe('failed')
    expect(result.reason).toMatch(/no-op axis/i)
  })

  it('a healthy probe verifies the preflight', () => {
    const result = evaluatePreflight(orderObs, { distinct_values: 4, row_count: 20 })
    expect(result.status).toBe('verified')
  })

  it('a missing probe result stays unverified — never silently verified', () => {
    expect(evaluatePreflight(orderObs, undefined).status).toBe('unverified')
  })

  it('does not mutate the input observability contract', () => {
    const snapshot = JSON.stringify(orderObs)
    evaluatePreflight(orderObs, { distinct_values: 1 })
    expect(JSON.stringify(orderObs)).toBe(snapshot)
  })
})

describe('priority ladder — P0/P1 blocks on false/unverified preflight', () => {
  it('blocks P0/P1 on failed or unverified preflight', () => {
    expect(isObservabilityBlocking({ status: 'failed' }, 'P0')).toBe(true)
    expect(isObservabilityBlocking({ status: 'unverified' }, 'P1')).toBe(true)
  })

  it('never blocks a verified preflight', () => {
    expect(isObservabilityBlocking({ status: 'verified' }, 'P0')).toBe(false)
  })

  it('P2/P3 failures stay visible but non-blocking', () => {
    expect(isObservabilityBlocking({ status: 'failed' }, 'P3')).toBe(false)
    expect(isObservabilityBlocking({ status: 'unverified' }, 'P2')).toBe(false)
  })
})

describe('representative substitution before manual escalation (reuses valueEquivalence)', () => {
  const groundedCollapse = {
    evidence_ids: ['CHG-7'],
    supports: 'shared-path',
    mechanism: {
      kind: 'shared-path', evidence_id: 'CHG-7',
      locator: 'src/shared#branch', quote: 'HTML and Text enter this branch',
    },
  }
  const evidenceInventory = new Map([
    ['CHG-7', 'src/shared#branch HTML and Text enter this branch'],
  ])

  it('substitutes an authorable observable representative instead of escalating', () => {
    const dimension = {
      id: 'metric-data-type',
      values: [
        { value: 'HTML', class_id: 'rich', authorable: false, observability: { status: 'failed' } },
        { value: 'Text', class_id: 'rich', authorable: true, observability: { status: 'verified' } },
      ],
    }
    const decisions = {
      priority: 'P1',
      representatives: { rich: 'HTML' },
      collapse_evidence: { rich: groundedCollapse },
      promotions: {},
    }
    const { dimension: partitioned, escalation } = planObservableSubstitution(dimension, decisions, evidenceInventory)
    expect(escalation).toBeNull()
    expect(partitioned.values.find((v) => v.value === 'Text').role).toBe('representative')
  })

  it('projects the live spine decision into the execution-contract substitution map', () => {
    const dimension = {
      id: 'metric-data-type', priority: 'P1',
      values: [
        { value: 'HTML', class_id: 'rich', authorable: false, observability: { status: 'failed' } },
        { value: 'Text', class_id: 'rich', authorable: true, observability: { status: 'verified' } },
      ],
      equivalence_decisions: {
        representatives: { rich: 'HTML' },
        collapse_evidence: { rich: groundedCollapse },
        promotions: {},
      },
    }
    expect(resolveObservableSubstitutions({ dimensions: [dimension] }, evidenceInventory)).toEqual({
      substitutions: { 'metric-data-type': { HTML: 'Text' } },
      escalations: {},
    })
  })

  it('escalates to manual only when no authorable observable representative exists', () => {
    const { dimension: partitioned, escalation } = planObservableSubstitution({
      id: 'metric-data-type',
      values: [{ value: 'HTML', class_id: 'rich', authorable: false, observability: { status: 'failed' } }],
    }, { priority: 'P1', representatives: {}, collapse_evidence: {}, promotions: {} })
    expect(partitioned).toBeNull()
    expect(escalation.route).toBe('manual')
  })
})
