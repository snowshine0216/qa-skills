import { describe, expect, it } from 'vitest'
import {
  STAGE_GATE_CONTRACTS,
  validateEvidenceSelection,
} from '../lib/gate-contracts.mjs'

describe('Stage gate contracts', () => {
  it('registers the revised Stage 1 evidence set', () => {
    expect(STAGE_GATE_CONTRACTS[1]).toEqual({
      automated: ['A1', 'A2', 'A3', 'A4', 'A5'],
      eyeball: ['E1', 'E2'],
    })
  })

  it('requires the complete active v7 Stage 2 evidence set', () => {
    expect(STAGE_GATE_CONTRACTS[2]).toEqual({
      automated: ['A1', 'A2', 'A3', 'A4', 'A5'], eyeball: ['E1', 'E2'],
    })
    expect(() => validateEvidenceSelection(2, ['A1', 'A2', 'A3', 'A4', 'E1', 'E2']))
      .toThrow('Stage 2 requires automated A1,A2,A3,A4,A5 and eyeball E1,E2')
  })

  it('does not grandfather the historical Stage 1 evidence set', () => {
    expect(() => validateEvidenceSelection(1, ['A1', 'A2', 'A3', 'A4', 'E1']))
      .toThrow('Stage 1 requires automated A1,A2,A3,A4,A5 and eyeball E1,E2')
  })

  it('rejects duplicate evidence IDs instead of treating them as a full selection', () => {
    expect(() => validateEvidenceSelection(1, [
      'A1', 'A2', 'A3', 'A4', 'A5', 'E1', 'E1',
    ])).toThrow('Stage 1 requires automated A1,A2,A3,A4,A5 and eyeball E1,E2')
  })
})
