import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_MD_PATH = resolve(__dirname, '..', '..', 'SKILL.md')

// Task 9 (coverage-contract v2, ADR 0024): SKILL.md predates the coverage-contract v2
// machinery landed in Tasks 1-8 (coverage_execution_manifest.json, the manifest-owned
// check/unit contract, the unsupported-execution-unit rename, strict status-precedence
// aggregation including `pass_with_parity`, and the review-exhaustion three-choice
// operator flow) — an operator reading SKILL.md alone would not learn any of this.
describe('SKILL.md — coverage-contract v2 documentation', () => {
  const md = readFileSync(SKILL_MD_PATH, 'utf8')

  it('mentions coverage_contract_version', () => {
    expect(md).toContain('coverage_contract_version')
  })

  it('documents the Unsupported execution unit concept', () => {
    expect(md).toMatch(/Unsupported execution unit/i)
  })

  it('documents pass_with_parity', () => {
    expect(md).toContain('pass_with_parity')
  })

  // #374 Task 3: attempts are charged at dispatch, so the orchestrator MUST pass the
  // manifest's authoritative generation to mark-scenario-dispatched. Without the flag
  // documented in both the serial and parallel protocols, every dispatch books attempt 1
  // and the retry budget never advances.
  it('instructs both Stage 6 protocols to pass --attempt <request.generation> to mark-scenario-dispatched', () => {
    const lines = md.split('\n').filter(l => l.includes('mark-scenario-dispatched'))
    expect(lines.length).toBeGreaterThanOrEqual(2)
    for (const line of lines) {
      expect(line).toMatch(/--attempt <(request|entry)\.generation>/)
    }
  })

  it('documents the review-exhaustion three-choice operator behavior', () => {
    expect(md).toMatch(/review.exhaustion/i)
    expect(md).toContain('retry_batch')
    expect(md).toContain('proceed_at_risk')
    expect(md).toMatch(/\bstop\b/)
  })
})
