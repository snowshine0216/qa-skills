import { describe, it, expect } from 'vitest'
import {
  createStageIndex,
  normalizeStageKey,
  registerStage,
  validateAttempt,
  validateStageName,
} from '../stageIndex.mjs'

describe('stageIndex', () => {
  it('trims surrounding whitespace from stage names', () => {
    expect(validateStageName('  Execute Scenario 1  ')).toBe('Execute Scenario 1')
  })

  it('rejects blank stage names after trim', () => {
    expect(() => validateStageName('   ')).toThrow('Stage name must not be empty')
  })

  it('rejects stage names with control characters', () => {
    expect(() => validateStageName('Bad\nStage')).toThrow('Stage name must not contain control characters')
  })

  it('rejects stage names longer than 120 characters', () => {
    expect(() => validateStageName('x'.repeat(121))).toThrow('Stage name must be 120 characters or fewer')
  })

  it('accepts stage names that are exactly 120 characters long', () => {
    expect(validateStageName('x'.repeat(120))).toBe('x'.repeat(120))
  })

  it('normalizes stage keys with whitespace collapse and slash replacement', () => {
    expect(normalizeStageKey(' Report / Export ')).toBe('report-~-export')
  })

  it('rejects non-positive attempts', () => {
    expect(() => validateAttempt(0)).toThrow('Attempt must be a positive integer')
  })

  it('rejects negative attempts', () => {
    expect(() => validateAttempt(-1)).toThrow('Attempt must be a positive integer')
  })

  it('rejects non-integer attempts', () => {
    expect(() => validateAttempt(1.5)).toThrow('Attempt must be a positive integer')
  })

  it('rejects non-numeric attempt strings', () => {
    expect(() => validateAttempt('two')).toThrow('Attempt must be a positive integer')
  })

  it('falls back to "stage" when normalization strips every character', () => {
    expect(normalizeStageKey('!!!')).toBe('stage')
  })

  it('adds a deterministic hash suffix when a second stage collides', () => {
    const index = createStageIndex({ runId: 'demo' })
    const first = registerStage(index, {
      stage: 'Alpha Stage',
      attempt: 1,
      registeredAt: '2026-04-23T04:00:00.000Z',
    })
    const second = registerStage(first.index, {
      stage: 'Alpha   Stage',
      attempt: 1,
      registeredAt: '2026-04-23T04:01:00.000Z',
    })

    expect(first.entry.stage_key).toBe('alpha-stage')
    expect(second.entry.stage_key).toBe('alpha-stage--06b51ece')
  })

  it('reuses the existing entry for the same stage and attempt', () => {
    const index = createStageIndex({ runId: 'demo' })
    const first = registerStage(index, {
      stage: 'Execute Scenario 1',
      attempt: 1,
      registeredAt: '2026-04-23T04:00:00.000Z',
    })
    const second = registerStage(first.index, {
      stage: 'Execute Scenario 1',
      attempt: 1,
      registeredAt: '2026-04-23T04:02:00.000Z',
    })

    expect(second.index.stages).toHaveLength(1)
    expect(second.entry.registered_at).toBe('2026-04-23T04:00:00.000Z')
  })
})
