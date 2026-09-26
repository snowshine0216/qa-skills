export function baseLedger(overrides = {}) {
  return {
    schemaVersion: 1,
    scopeDomain: 'product-code',
    changeStatus: 'no-regression-evidence',
    causalStatus: 'unproven',
    failureLayer: 'unresolved',
    expectedContractEvidence: ['requirements/supported-behavior.md'],
    observedFacts: [
      { id: 'fact-1', statement: 'The action fails in-house.', evidence: ['inhouse/repro.png'] },
    ],
    inferences: [],
    unknowns: ['Whether an equivalent prior build succeeds.'],
    hypotheses: [
      { id: 'hyp-1', statement: 'The guard blocks the action.', status: 'viable', evidence: ['src/guard.ts:10'] },
    ],
    discriminatingTests: [],
    mechanismChain: [
      { stage: 'trigger', statement: 'The user drags the handle.', evidence: ['inhouse/repro.png'] },
      { stage: 'guard-business-logic', statement: 'The guard evaluates false.', evidence: ['src/guard.ts:10'] },
    ],
    candidateChanges: [
      { url: 'https://github.example/pr/10', role: 'guard-enforcement', evidence: ['analysis/git-blame-guard.txt'] },
    ],
    ...overrides,
  }
}

export function provenRegressionLedger(overrides = {}) {
  return baseLedger({
    changeStatus: 'proven-regression',
    causalStatus: 'established',
    unknowns: [],
    equivalenceMatrix: {
      comparedTo: 'customer-complaint-contract',
      good: { build: '26.05.100', deployment: 'prod-a', outcome: 'passes', evidence: ['good/repro.png'] },
      bad: { build: '26.06.100', deployment: 'prod-b', outcome: 'fails', evidence: ['bad/repro.png'] },
      same: {
        action: true,
        objectDataShape: true,
        flagsSettings: true,
        successCriterion: true,
      },
    },
    hypotheses: [
      { id: 'hyp-1', statement: 'PR 10 changed the persisted width.', status: 'supported', evidence: ['diff/pr-10.patch'] },
      { id: 'hyp-2', statement: 'A server setting changed.', status: 'falsified', evidence: ['tests/setting-control.txt'] },
    ],
    discriminatingTests: [
      {
        id: 'test-1',
        hypothesisIds: ['hyp-1', 'hyp-2'],
        outcome: 'Reverting PR 10 restores saved width with settings unchanged.',
        evidence: ['tests/revert-pr-10.txt'],
        controls: {
          method: 'controlled-comparison',
          changedVariables: [{
            name: 'code-version',
            baseline: 'PR 10 active',
            comparison: 'PR 10 reverted',
            evidence: ['tests/revert-pr-10.txt'],
          }],
          heldConstants: [{
            name: 'server-settings',
            value: 'Unchanged between runs',
            evidence: ['tests/setting-control.txt'],
          }],
          initialState: [{
            dimension: 'input-fixture',
            applicability: 'relevant',
            baseline: 'Saved-width fixture A',
            comparison: 'Saved-width fixture A',
            evidence: ['tests/revert-pr-10.txt'],
          }],
          unresolvedConfounders: [],
          rationale: 'The revert changes only the candidate code while preserving the input and server settings.',
          traceEvidence: [],
        },
      },
    ],
    mechanismChain: [
      { stage: 'trigger', statement: 'The user resizes the column.', evidence: ['bad/repro.png'] },
      { stage: 'guard-business-logic', statement: 'The new branch writes the width.', evidence: ['src/resize.ts:20'] },
      { stage: 'persistence-output-consumer', statement: 'The saved width is read on reopen.', evidence: ['src/load.ts:30'] },
    ],
    candidateChanges: [
      {
        url: 'https://github.example/pr/10',
        role: 'introducing',
        mergeDate: '2026-05-20',
        withinFirstBadWindow: true,
        firstBadWindowEvidence: ['comparisons/first-bad-window.md'],
        parentDiffEvidence: ['diff/pr-10.patch'],
        deployedEvidence: ['deploy/prod-b.txt'],
        mechanismEvidence: ['src/resize.ts:20'],
        propagationEvidence: ['src/load.ts:30'],
        counterfactualEvidence: ['tests/revert-pr-10.txt'],
      },
    ],
    ...overrides,
  })
}
