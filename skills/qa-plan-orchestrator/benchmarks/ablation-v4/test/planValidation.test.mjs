import { describe, expect, it } from 'vitest'
import { validateGeneratedPlan } from '../lib/planValidation.mjs'

describe('common ablation plan validation', () => {
  it('requires plan structure, scenarios, and all six source-family trace markers', () => {
    const bad = validateGeneratedPlan('Feature QA Plan (BCIN-8194)\n')
    expect(bad.blocking_gaps).toContain('missing ## Pre-Requisites')
    expect(bad.blocking_gaps).toContain('no prioritized scenarios')
    expect(bad.blocking_gaps).toContain('missing source traceability: jira')

    const good = `Feature QA Plan (BCIN-8194)
## Pre-Requisites
> No additional fixtures required — existing objects are used.
- EndToEnd
    * Snapshot delivery <P1>
        - Open Snapshot
            - Snapshot appears
<!-- Sources: jira confluence github figma wiki xf -->`
    expect(validateGeneratedPlan(good)).toEqual({ blocking_gaps: [], deterministic_quality: 1 })
  })

  it('requires explicit analysis risk ids instead of guessing obligation coverage from plan prose', () => {
    const shallow = `Feature QA Plan (BCIN-8194)
## Pre-Requisites
  * Snapshot delivery <P1>
<!-- Sources: jira confluence github figma wiki xf -->`
    const result = validateGeneratedPlan(shallow, { requiredRiskIds: ['RISK-001', 'RISK-002'] })
    expect(result.blocking_gaps).toContain('missing analysis risks: RISK-001, RISK-002')
    expect(result.retained_risk_ids).toEqual([])
    expect(result).not.toHaveProperty('covered_obligation_ids')
    expect(validateGeneratedPlan(shallow, { requireRiskIds: true }).blocking_gaps).toContain('analysis emitted no stable RISK-### ids')
  })
})
