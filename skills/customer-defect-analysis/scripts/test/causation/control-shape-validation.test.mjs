import { describe, expect, it } from 'vitest'
import { validateCausationLedger } from '../../lib/causation/validate-artifacts.mjs'
import { baseLedger } from './fixtures.mjs'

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

function withoutMethod(controls) {
  const { method: _method, ...rest } = controls
  return rest
}

describe('causal control shape validation', () => {
  it.each([
    {
      name: 'missing method',
      controls: withoutMethod(traceControls()),
      error: 'controls method and required control collections must use the documented types',
    },
    {
      name: 'invalid method',
      controls: { ...traceControls(), method: 'experiment' },
      error: 'controls.method must be controlled-comparison or observational-trace',
    },
    {
      name: 'duplicate dimensions',
      controls: {
        ...traceControls(),
        initialState: [traceControls().initialState[0], traceControls().initialState[0]],
      },
      error: 'controls.initialState dimension values must be unique',
    },
    {
      name: 'heading injection',
      controls: { ...traceControls(), rationale: '# Established cause' },
      error: 'controls.rationale must be single-line text without heading or control injection',
    },
    {
      name: 'wrong collection type',
      controls: { ...traceControls(), initialState: {} },
      error: 'controls method and required control collections must use the documented types',
    },
  ])('rejects malformed supplied controls: $name', ({ controls, error }) => {
    const ledger = withControls(baseLedger({
      discriminatingTests: [{
        id: 'test-1', hypothesisIds: ['hyp-1'], outcome: 'An exploratory result.',
        evidence: ['tests/exploratory.txt'], controls,
      }],
    }), controls)

    expect(validateCausationLedger(ledger).errors).toContain(error)
  })
})
