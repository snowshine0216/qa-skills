import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateClarificationCases } from '../lib/evaluate.mjs'
import { buildClarificationPacket } from '../../../scripts/lib/clarification/packet.mjs'

const cases = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../cases.json'), 'utf8'),
).cases

describe('evaluateClarificationCases', () => {
  it('returns case_validation without scoring when cases are invalid', async () => {
    const result = await evaluateClarificationCases({
      cases: [],
      buildClarificationPacket,
    })
    expect(result.passed).toBe(false)
    expect(result.perCase).toEqual([])
    expect(result.gateResults.case_validation.ok).toBe(false)
    expect(result.gateResults.case_validation.errors.length).toBeGreaterThan(0)
  })

  it('scores the committed corpus at 100% with the real packet builder', async () => {
    const result = await evaluateClarificationCases({ cases, buildClarificationPacket })
    expect(result.gateResults.case_validation).toBeUndefined()
    expect(result.passed).toBe(true)
    expect(result.gateResults.exact_decision_match.value).toBe(1)
    expect(result.gateResults.silent_misdecision_rate.value).toBe(0)
    expect(result.gateResults.family_pass_rate.value).toBe(1)
    expect(result.perCase.every((row) => row.packet)).toBe(true)
  })
})
