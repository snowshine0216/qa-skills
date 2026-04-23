import { describe, expect, it } from 'vitest'
import {
  BASELINE_TICKETS,
  PHASE_IDS,
  buildCaseId,
  buildPhaseCases,
  buildFixtureDir,
  buildExpectedDir,
  buildGoldenPath,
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

  it('buildFixtureDir constructs the correct fixture path', () => {
    expect(buildFixtureDir('BCFR-3801', 'phase3')).toBe(
      'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/phases/phase3/input',
    )
  })

  it('buildExpectedDir constructs the correct expected path', () => {
    expect(buildExpectedDir('BCFR-3801', 'phase3')).toBe(
      'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/phases/phase3/expected',
    )
  })

  it('buildGoldenPath constructs the correct golden markdown path', () => {
    expect(buildGoldenPath('BCFR-3801')).toBe(
      'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCFR-3801.md',
    )
  })

  it('buildPhaseCases includes complete case shape with all required fields', () => {
    const cases = buildPhaseCases()
    const firstCase = cases[0]
    expect(firstCase).toEqual({
      id: 'BCFR-3801-phase3',
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      suite: 'non_user_facing',
      fixture: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/phases/phase3/input',
      expectedDir: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCFR-3801/phases/phase3/expected',
      golden: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCFR-3801.md',
      expected_verdict: 'pass',
      tags: ['canonical', 'non_user_facing', 'phase3'],
    })
    expect(Object.isFrozen(firstCase.tags)).toBe(true)
  })

  it('verifies all exported constants are immutable', () => {
    expect(Object.isFrozen(PHASE_IDS)).toBe(true)
    expect(Object.isFrozen(BASELINE_TICKETS)).toBe(true)
    BASELINE_TICKETS.forEach((ticket) => {
      expect(Object.isFrozen(ticket)).toBe(true)
      expect(Object.isFrozen(ticket.tags)).toBe(true)
    })
  })
})
