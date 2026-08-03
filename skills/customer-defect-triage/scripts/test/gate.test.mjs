import { describe, expect, it } from 'vitest'

const loadGate = () => import('../lib/gate.mjs').catch(() => ({}))

const greenGate = (overrides = {}) => ({
  schemaVersion: 1,
  stage: 1,
  decision: 'green',
  evaluatedAt: '2026-08-03T08:00:00.000Z',
  commit: '0123456789abcdef0123456789abcdef01234567',
  automatedChecks: [
    { id: 'A1', status: 'pass', evidence: 'automated/A1.txt' },
  ],
  eyeballChecks: [
    { id: 'E1', status: 'approved', evidence: 'eyeball/E1.md' },
  ],
  approvedBy: 'reviewer-account',
  ...overrides,
})

describe('validateGateResult', () => {
  it('rejects a missing prerequisite gate', async () => {
    const { validateGateResult } = await loadGate()

    expect(validateGateResult).toBeTypeOf('function')
    expect(() => validateGateResult(null, 1, ['A1', 'E1']))
      .toThrow('Stage 1 gate result is missing')
  })

  it('accepts a green approved gate with all required evidence', async () => {
    const { validateGateResult } = await loadGate()

    expect(validateGateResult).toBeTypeOf('function')
    expect(validateGateResult(greenGate(), 1, ['A1', 'E1']))
      .toEqual(greenGate())
  })

  it.each([
    ['a red decision', greenGate({ decision: 'red' }), 'decision must be green'],
    ['the wrong stage', greenGate({ stage: 2 }), 'expected stage 1'],
    ['an invalid commit', greenGate({ commit: 'abc123' }), '40-character commit'],
    ['no human approver', greenGate({ approvedBy: '' }), 'human approval'],
    [
      'a failed automated check',
      greenGate({ automatedChecks: [{ id: 'A1', status: 'fail', evidence: 'automated/A1.txt' }] }),
      'required evidence A1 is not passing',
    ],
    ['missing evidence', greenGate(), 'required evidence A2 is missing'],
  ])('rejects %s', async (_label, document, message) => {
    const { validateGateResult } = await loadGate()
    const required = message.includes('A2') ? ['A1', 'A2', 'E1'] : ['A1', 'E1']

    expect(validateGateResult).toBeTypeOf('function')
    expect(() => validateGateResult(document, 1, required)).toThrow(message)
  })
})
