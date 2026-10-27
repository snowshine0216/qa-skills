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

  it('scores independent WDIO acceptance even when the browser rejects the plan', async () => {
    const casesWithWdioRejection = cases.map((kase) => kase.id === 'RC-S5-02'
      ? { ...kase, expected: { ...kase.expected, wdio_input_ok: false } }
      : kase)
    const result = await evaluateClarificationCases({ cases: casesWithWdioRejection, buildClarificationPacket })
    const invalid = result.perCase.find((row) => row.id === 'RC-S5-02')
    expect(invalid.actual.consumer_ok).toBe(false)
    expect(invalid.actual.wdio_input_ok).toBe(true)
    expect(invalid.exactMatch).toBe(false)
    expect(result.gateResults.family_pass_rate.detail.find(
      (row) => row.family === 'present-invalid-never-fallback',
    ).ok).toBe(false)
  })
})
