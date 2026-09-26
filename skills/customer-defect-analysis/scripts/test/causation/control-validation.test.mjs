import { describe, expect, it } from 'vitest'
import {
  renderCausalEvidenceSection,
  validateCausationLedger,
} from '../../lib/causation/validate-artifacts.mjs'
import { baseLedger, provenRegressionLedger } from './fixtures.mjs'

function withControls(ledger, controls) {
  return {
    ...ledger,
    discriminatingTests: ledger.discriminatingTests.map((test, index) => (
      index === 0 ? { ...test, controls } : test
    )),
  }
}

function traceControls() {
  return {
    method: 'observational-trace',
    changedVariables: [],
    heldConstants: [],
    initialState: [{
      dimension: 'runtime-state',
      applicability: 'relevant',
      baseline: 'Width enters the persistence branch',
      comparison: 'Width reaches the reopen consumer',
      evidence: ['tests/revert-pr-10.txt'],
    }],
    unresolvedConfounders: [],
    rationale: 'The trace excludes the server-setting hypothesis by following the value through the client persistence path.',
    traceEvidence: ['tests/runtime-trace.json'],
  }
}

describe('causal control validation', () => {
  it('rejects established causation when prompt state and execution history change together', () => {
    const original = provenRegressionLedger()
    const controls = {
      ...original.discriminatingTests[0].controls,
      changedVariables: [
        {
          name: 'prompt-answer', baseline: 'All elements', comparison: 'Single element',
          evidence: ['tests/prompt-control.txt'],
        },
        {
          name: 'execution-history', baseline: 'Never executed', comparison: 'Previously executed',
          evidence: ['tests/history-control.txt'],
        },
      ],
      unresolvedConfounders: [{
        name: 'cache-state',
        reason: 'The comparison does not isolate cached state from execution history.',
      }],
    }
    const ledger = withControls(original, controls)
    const snapshot = JSON.stringify(ledger)

    const result = validateCausationLedger(ledger)

    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toMatch(/controlled-comparison|confound/i)
    expect(JSON.stringify(ledger)).toBe(snapshot)
  })

  it('accepts a matched one-factor control without discarding existing causal proof gates', () => {
    const original = provenRegressionLedger()
    const controls = {
      ...original.discriminatingTests[0].controls,
      initialState: [
        ...original.discriminatingTests[0].controls.initialState,
        {
          dimension: 'code-version',
          applicability: 'relevant',
          baseline: 'PR 10 active',
          comparison: 'PR 10 reverted',
          evidence: ['tests/revert-pr-10.txt'],
        },
      ],
    }

    expect(validateCausationLedger(withControls(original, controls)))
      .toEqual({ valid: true, errors: [] })
  })

  it('rejects a changed variable whose relevant initial state contradicts the comparison', () => {
    const original = provenRegressionLedger()
    const controls = {
      ...original.discriminatingTests[0].controls,
      initialState: [
        ...original.discriminatingTests[0].controls.initialState,
        {
          dimension: 'code-version',
          applicability: 'relevant',
          baseline: 'PR 10 active',
          comparison: 'PR 10 active',
          evidence: ['tests/revert-pr-10.txt'],
        },
      ],
    }

    const result = validateCausationLedger(withControls(original, controls))

    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toMatch(/fully qualifying controlled-comparison/i)
  })

  it('accepts an evidenced observational trace without inventing an intervention', () => {
    const ledger = withControls(provenRegressionLedger(), traceControls())

    expect(validateCausationLedger(ledger)).toEqual({ valid: true, errors: [] })
  })

  it('keeps a well-formed confounded control usable for a lower causal status', () => {
    const ledger = baseLedger({
      discriminatingTests: [{
        id: 'test-1',
        hypothesisIds: ['hyp-1'],
        outcome: 'The exploratory comparison changed state and history.',
        evidence: ['tests/exploratory.txt'],
        controls: {
          method: 'controlled-comparison',
          changedVariables: [],
          heldConstants: [],
          initialState: [],
          unresolvedConfounders: [{
            name: 'execution-history',
            reason: 'The starting history was not matched.',
          }],
        },
      }],
    })

    expect(validateCausationLedger(ledger)).toEqual({ valid: true, errors: [] })
    expect(renderCausalEvidenceSection(ledger)).toContain('Control proof gaps:')
    expect(renderCausalEvidenceSection(ledger)).toContain('unresolved confounders remain')
  })

  it('keeps placeholder semantic values as lower-status proof gaps', () => {
    const ledger = baseLedger({
      discriminatingTests: [{
        id: 'test-1',
        hypothesisIds: ['hyp-1'],
        outcome: 'The exploratory trace has not been classified.',
        evidence: ['tests/exploratory.txt'],
        controls: {
          method: 'TBD',
          changedVariables: [],
          heldConstants: [],
          initialState: [],
          unresolvedConfounders: [],
          rationale: 'TBD',
        },
      }],
    })

    expect(validateCausationLedger(ledger)).toEqual({ valid: true, errors: [] })
    expect(renderCausalEvidenceSection(ledger)).toContain('a recognized control method is required')
  })

  it('rejects an old established ledger without mutating or silently downgrading it', () => {
    const current = provenRegressionLedger()
    const { controls: _controls, ...testWithoutControls } = current.discriminatingTests[0]
    const ledger = { ...current, discriminatingTests: [testWithoutControls] }
    const snapshot = JSON.stringify(ledger)

    const result = validateCausationLedger(ledger)

    expect(result.errors).toContain(
      'established root cause requires one fully qualifying controlled-comparison or observational-trace; supply real control evidence or deliberately reassess causalStatus',
    )
    expect(JSON.stringify(ledger)).toBe(snapshot)
  })

  it('reports incomplete relevant state as a proof gap instead of throwing', () => {
    const current = provenRegressionLedger()
    const controls = {
      ...current.discriminatingTests[0].controls,
      initialState: [{
        dimension: 'input-fixture', applicability: 'relevant', evidence: ['tests/revert-pr-10.txt'],
      }],
    }

    const result = validateCausationLedger(withControls(current, controls))

    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toMatch(/fully qualifying controlled-comparison/)
  })

  it('renders complete control inputs through the actual causal projection', () => {
    const section = renderCausalEvidenceSection(provenRegressionLedger())

    expect(section).toContain('Control method: `controlled-comparison`.')
    expect(section).toContain('`code-version` baseline: PR 10 active; comparison: PR 10 reverted')
    expect(section).toContain('`input-fixture` baseline: Saved-width fixture A; comparison: Saved-width fixture A')
    expect(section).toContain('Trace evidence: none required for controlled comparison.')
    expect(section).not.toContain('Trace evidence: <incomplete>')
    expect(section).toContain('Control proof gaps: none.')
  })
})
