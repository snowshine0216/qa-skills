import { describe, expect, it } from 'vitest'
import {
  BASELINE_TICKETS,
  PHASE_IDS,
  buildCaseId,
  buildPhaseCases,
} from '../lib/phaseMatrix.mjs'

describe('phaseMatrix', () => {
  it('keeps the reviewed ticket and phase order stable', () => {
    expect(BASELINE_TICKETS.map((entry) => entry.featureId)).toEqual([
      'BCFR-3801',
      'BCIN-976',
    ])
    expect(PHASE_IDS).toEqual([
      'phase3',
      'phase4a',
      'phase4b',
      'phase5a',
      'phase5b',
      'phase6',
      'phase7',
    ])
  })

  it('expands the 14 canonical cases in deterministic order', () => {
    expect(buildCaseId('BCFR-3801', 'phase3')).toBe('BCFR-3801-phase3')
    expect(buildPhaseCases().map((entry) => entry.id)).toEqual([
      'BCFR-3801-phase3',
      'BCFR-3801-phase4a',
      'BCFR-3801-phase4b',
      'BCFR-3801-phase5a',
      'BCFR-3801-phase5b',
      'BCFR-3801-phase6',
      'BCFR-3801-phase7',
      'BCIN-976-phase3',
      'BCIN-976-phase4a',
      'BCIN-976-phase4b',
      'BCIN-976-phase5a',
      'BCIN-976-phase5b',
      'BCIN-976-phase6',
      'BCIN-976-phase7',
    ])
  })
})
