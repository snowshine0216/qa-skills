import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  COVERAGE_RECEIPT_CASE_KEYS,
  COVERAGE_RECEIPT_CLEANUP_KEYS,
  COVERAGE_RECEIPT_KEYS,
  COVERAGE_RECEIPT_LOCATOR_KEYS,
  COVERAGE_RECEIPT_STEP_KEYS,
  COVERAGE_RECEIPT_VERSION,
  validateCoverageReceipt,
} from '../../lib/author/coverageReceipt.mjs'
import { cloneJson } from '../contract/loadFixture.mjs'
import {
  completeSixCaseReceipt,
  CONFIG,
  GRID,
  SIX_CASE_CONTRACT,
  sixCaseFileTexts,
  SPEC,
} from './fixtures/sixCaseCoverage.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const EVIDENCE = resolve(
  SKILL_ROOT,
  '../../docs/evidence/qa-wdio-author-actionable-plans/s4/author-receipt-review.md',
)

function validInput(overrides = {}) {
  const contract = overrides.contract ?? SIX_CASE_CONTRACT
  const receipt = overrides.receipt ?? completeSixCaseReceipt(contract)
  const fileTexts = overrides.fileTexts ?? sixCaseFileTexts(contract, receipt)
  return { receipt, contract, fileTexts, ...overrides }
}

describe('coverage receipt schema', () => {
  it('freezes exact keys and version', () => {
    expect(COVERAGE_RECEIPT_VERSION).toBe('author-coverage-receipt/v1')
    expect([...COVERAGE_RECEIPT_KEYS]).toEqual(['version', 'cases'])
    expect([...COVERAGE_RECEIPT_CASE_KEYS]).toEqual(['id', 'steps', 'cleanup'])
    expect([...COVERAGE_RECEIPT_STEP_KEYS]).toEqual(['index', 'action', 'expected'])
    expect([...COVERAGE_RECEIPT_LOCATOR_KEYS]).toEqual(['path', 'anchor'])
    expect([...COVERAGE_RECEIPT_CLEANUP_KEYS]).toEqual(['index', 'path', 'anchor'])
    expect(Object.isFrozen(COVERAGE_RECEIPT_KEYS)).toBe(true)
    expect(Object.isFrozen(COVERAGE_RECEIPT_CASE_KEYS)).toBe(true)
    expect(Object.isFrozen(COVERAGE_RECEIPT_STEP_KEYS)).toBe(true)
    expect(Object.isFrozen(COVERAGE_RECEIPT_LOCATOR_KEYS)).toBe(true)
    expect(Object.isFrozen(COVERAGE_RECEIPT_CLEANUP_KEYS)).toBe(true)
  })
})

describe('validateCoverageReceipt', () => {
  it('accepts a complete six-case receipt', () => {
    const input = validInput()
    const before = JSON.stringify(input)
    const result = validateCoverageReceipt(input)
    expect(result).toEqual({ ok: true, errors: [] })
    expect(JSON.stringify(input)).toBe(before)
  })

  it('fails when the receipt is missing', () => {
    const result = validateCoverageReceipt(validInput({ receipt: null }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /coverage receipt/i.test(error))).toBe(true)
  })

  it('fails duplicate case+index rows', () => {
    const receipt = completeSixCaseReceipt()
    receipt.cases[0].steps.push({ ...receipt.cases[0].steps[0] })
    const result = validateCoverageReceipt(validInput({ receipt }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /duplicate/i.test(error))).toBe(true)
  })

  it('fails an out-of-allowlist path', () => {
    const receipt = completeSixCaseReceipt()
    receipt.cases[0].steps[0].action = {
      path: 'tests/wdio/unrelated.spec.js',
      anchor: receipt.cases[0].steps[0].action.anchor,
    }
    const result = validateCoverageReceipt(validInput({ receipt }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /allowlist/i.test(error))).toBe(true)
  })

  it('fails when an anchor is absent from the post-author file text', () => {
    const receipt = completeSixCaseReceipt()
    const fileTexts = sixCaseFileTexts()
    fileTexts[SPEC] = fileTexts[SPEC].replace(receipt.cases[0].steps[0].action.anchor, '')
    const result = validateCoverageReceipt(validInput({ receipt, fileTexts }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /anchor/i.test(error))).toBe(true)
  })

  it('fails an empty anchor', () => {
    const receipt = completeSixCaseReceipt()
    receipt.cases[0].cleanup[0] = { ...receipt.cases[0].cleanup[0], anchor: '' }
    const result = validateCoverageReceipt(validInput({ receipt }))
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => /anchor/i.test(error))).toBe(true)
  })

  it('fails extra or missing selected cases', () => {
    const missing = completeSixCaseReceipt()
    missing.cases = missing.cases.slice(1)
    const extra = completeSixCaseReceipt()
    extra.cases = [...extra.cases, { ...extra.cases[0], id: 'BCIN-9016_99' }]
    expect(validateCoverageReceipt(validInput({ receipt: missing })).ok).toBe(false)
    expect(validateCoverageReceipt(validInput({ receipt: extra })).ok).toBe(false)
  })
})

describe('s4 author-receipt-review evidence', () => {
  it('embeds the complete six-case receipt JSON', () => {
    const committed = readFileSync(EVIDENCE, 'utf8')
    const receipt = completeSixCaseReceipt()
    expect(committed).toContain(JSON.stringify(receipt, null, 2))
    expect(committed).toContain(COVERAGE_RECEIPT_VERSION)
    expect(committed).toContain(SPEC)
    expect(committed).toContain(GRID)
    expect(committed).toContain(CONFIG)
    expect(committed).not.toMatch(/^\s*password\s*[:=]/im)
    for (const row of receipt.cases) {
      for (const step of row.steps) {
        expect(committed).toContain(step.action.anchor)
        expect(committed).toContain(step.expected.anchor)
      }
      for (const item of row.cleanup) expect(committed).toContain(item.anchor)
    }
  })
})
