// Task 8 Step 2 (TDD RED first): a gap finding that FALSIFIES an equivalence
// claim must become a REVIEWABLE boundary-class proposal — never a direct edit
// of the standing registry (plan-constraints "Value equivalence and registry
// lifecycle": boundary-registry changes remain reviewable proposals; runtime
// code never appends or publishes automatically).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import {
  buildBoundaryClassProposal,
  buildBoundaryClassProposals,
} from '../lib/buildBoundaryClassProposal.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const MODULE_PATH = resolve(TEST_DIR, '../lib/buildBoundaryClassProposal.mjs')

const falsifyingFinding = () => ({
  verdict: 'new',
  pattern_id: 'xf_numeric_value_oracle_split',
  defect_keys: ['BCIN-9210'],
  falsified_equivalence: {
    claim: 'numeric values share one oracle',
    dimension: 'metric-data-type-columns',
    counterexample: {
      value: 'Big Decimal',
      expected: 'rows reorder in ascending numeric order',
      observed: 'rows reorder in lexicographic string order',
    },
    applies_when: 'feature sorts, compares, or aggregates metric values across numeric data types',
  },
})

describe('buildBoundaryClassProposal (Task 8 Step 2)', () => {
  it('emits a reviewable proposal from a finding that falsifies "numeric values share one oracle"', () => {
    const proposal = buildBoundaryClassProposal(falsifyingFinding(), { issueKey: 'BCIN-8337' })

    expect(proposal).not.toBeNull()
    expect(proposal.class_id).toBeTruthy()
    expect(proposal.falsified_claim).toBe('numeric values share one oracle')
    expect(proposal.counterexample).toMatchObject({
      value: 'Big Decimal',
      expected: 'rows reorder in ascending numeric order',
      observed: 'rows reorder in lexicographic string order',
    })
    expect(proposal.applies_when).toMatch(/numeric data types/)
    expect(proposal.provenance).toMatchObject({
      feature: 'BCIN-8337',
      defect_keys: ['BCIN-9210'],
      pattern_id: 'xf_numeric_value_oracle_split',
      source: 'qa-plan-gap-miner',
    })
    expect(proposal.suggested_action).toMatch(/review/i)
  })

  it('proposes a feature-local candidate row with zeroed counters and no owner decision', () => {
    const proposal = buildBoundaryClassProposal(falsifyingFinding(), { issueKey: 'BCIN-8337' })
    expect(proposal.proposed_row).toEqual({
      status: 'feature-local-candidate',
      owner: null,
      match_count: 0,
      execution_yield: 0,
      false_positive_count: 0,
    })
    // Promotion to shared is the knowledge curator's decision — the proposal
    // only records the bar, it never claims it is met.
    expect(proposal.promotion_requires).toMatch(/two independent features|Critical\/P0/)
    expect(proposal.review).toEqual({ decided: false, reviewer_reason: null })
  })

  it('returns null for a finding that falsifies nothing', () => {
    const finding = { verdict: 'new', pattern_id: 'xf_plain_gap', defect_keys: ['BCIN-1'] }
    expect(buildBoundaryClassProposal(finding, { issueKey: 'BCIN-8337' })).toBeNull()
  })

  it('returns null when the falsification block lacks a claim or a counterexample value', () => {
    const noClaim = falsifyingFinding()
    noClaim.falsified_equivalence = { ...noClaim.falsified_equivalence, claim: '' }
    expect(buildBoundaryClassProposal(noClaim, { issueKey: 'BCIN-8337' })).toBeNull()

    const noValue = falsifyingFinding()
    noValue.falsified_equivalence = {
      ...noValue.falsified_equivalence,
      counterexample: { value: '', expected: 'x', observed: 'y' },
    }
    expect(buildBoundaryClassProposal(noValue, { issueKey: 'BCIN-8337' })).toBeNull()
  })

  it('buildBoundaryClassProposals maps a findings array, dropping non-falsifying entries', () => {
    const findings = [
      falsifyingFinding(),
      { verdict: 'reinforce_additive', pattern_id: 'xf_other', defect_keys: ['BCIN-2'] },
    ]
    const proposals = buildBoundaryClassProposals(findings, { issueKey: 'BCIN-8337' })
    expect(proposals).toHaveLength(1)
    expect(proposals[0].provenance.feature).toBe('BCIN-8337')
  })

  it('does not mutate its inputs', () => {
    const finding = falsifyingFinding()
    const frozen = JSON.parse(JSON.stringify(finding))
    buildBoundaryClassProposal(finding, { issueKey: 'BCIN-8337' })
    expect(finding).toEqual(frozen)
  })

  it('is pure: the module performs no filesystem I/O, so it cannot edit the registry directly', () => {
    const source = readFileSync(MODULE_PATH, 'utf8')
    expect(source).not.toMatch(/node:fs|from ['"]fs['"]|child_process/)
  })
})
