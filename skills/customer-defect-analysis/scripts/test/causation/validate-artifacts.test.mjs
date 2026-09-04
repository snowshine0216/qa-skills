import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  assertPublishableArtifacts,
  renderCausalEvidenceSection,
  validateCausationLedger,
} from '../../lib/causation/validate-artifacts.mjs'
import { artifactOnlyCommentDraft, reproducedCommentDraft } from '../draft/comment-draft.mjs'
import { baseLedger, provenRegressionLedger } from './fixtures.mjs'

const CAUSATION_TEMPLATE = fileURLToPath(new URL('../../../templates/causation.v2.json', import.meta.url))
const INSPECT_REFERENCE = fileURLToPath(new URL('../../../references/inspect.md', import.meta.url))
const DRAFT_FIXTURES = fileURLToPath(new URL('../draft/fixtures', import.meta.url))

function fixture(name) {
  return readFileSync(`${DRAFT_FIXTURES}/${name}`, 'utf8')
}

describe('renderCausalEvidenceSection', () => {
  it('deterministically renders the complete structured section', () => {
    expect(renderCausalEvidenceSection(baseLedger())).toBe([
      '## Classification and causal evidence',
      '',
      '- Axes: `scopeDomain: product-code`; `changeStatus: no-regression-evidence`; `causalStatus: unproven`.',
      '- Conclusion: change history is `no-regression-evidence`; causation is `unproven`.',
      '- Expected contract evidence:',
      '  - `requirements/supported-behavior.md`',
      '- Observed facts:',
      '  - `fact-1` The action fails in-house. — evidence: `inhouse/repro.png`',
      '- Hypotheses:',
      '  - `hyp-1` [viable] The guard blocks the action. — evidence: `src/guard.ts:10`',
      '- Discriminating tests: none recorded.',
      '- Mechanism:',
      '  - `trigger` The user drags the handle. — evidence: `inhouse/repro.png`',
      '  - `guard-business-logic` The guard evaluates false. — evidence: `src/guard.ts:10`',
      '- Candidate changes:',
      '  - `guard-enforcement`: https://github.example/pr/10 — evidence: `analysis/git-blame-guard.txt`',
      '- Evidence gaps:',
      '  - Whether an equivalent prior build succeeds.',
    ].join('\n'))
  })

  it('renders the runtime layer only for schemaVersion 2 ledgers', () => {
    const ledger = baseLedger({
      schemaVersion: 2,
      failureLayer: 'unresolved',
      failureLayerEvidence: {
        runtimeEvidence: [], discriminatingEvidence: [], clientFailureEvidence: [],
        serverFailureEvidence: [], crossLayerEvidence: [],
      },
    })
    expect(renderCausalEvidenceSection(ledger)).toContain('- Runtime layer: `failureLayer: unresolved`.')
  })

  it('projects every verdict-bearing evidence mapping', () => {
    const section = renderCausalEvidenceSection(provenRegressionLedger())

    expect(section).toContain('- Expected contract evidence:')
    expect(section).toContain('`requirements/supported-behavior.md`')
    expect(section).toContain('- Observed facts:')
    expect(section).toContain('`fact-1` The action fails in-house. — evidence: `inhouse/repro.png`')
    expect(section).toContain('- Hypotheses:')
    expect(section).toContain('`hyp-1` [supported] PR 10 changed the persisted width. — evidence: `diff/pr-10.patch`')
    expect(section).toContain('- Discriminating tests:')
    expect(section).toContain('Reverting PR 10 restores saved width with settings unchanged.')
    expect(section).toContain('- Mechanism:')
    expect(section).toContain('`persistence-output-consumer`')
    expect(section).toContain('first-bad-window: `comparisons/first-bad-window.md`')
    expect(section).toContain('counterfactual: `tests/revert-pr-10.txt`')
  })
})

describe('validateCausationLedger', () => {
  it('keeps the v2 scaffold and documented example aligned with every failure-layer evidence key', () => {
    const keys = ['runtimeEvidence', 'discriminatingEvidence', 'clientFailureEvidence', 'serverFailureEvidence', 'crossLayerEvidence']
    const template = JSON.parse(readFileSync(CAUSATION_TEMPLATE, 'utf8'))
    expect(Object.keys(template.failureLayerEvidence)).toEqual(keys)
    for (const key of keys) expect(readFileSync(INSPECT_REFERENCE, 'utf8')).toContain(`"${key}": []`)
  })
  it('keeps legacy schemaVersion 1 ledgers valid without a failure layer and preserves its projection', () => {
    const ledger = baseLedger({ failureLayer: undefined })
    expect(validateCausationLedger(ledger)).toEqual({ valid: true, errors: [] })
    expect(renderCausalEvidenceSection(ledger)).not.toContain('failureLayer:')
  })

  it('requires runtime and discriminating layer evidence for resolved schemaVersion 2 layers', () => {
    const ledger = baseLedger({
      schemaVersion: 2,
      failureLayer: 'frontend-client',
      failureLayerEvidence: {
        runtimeEvidence: ['analysis/network/captures.json', 'analysis/console/captures.json'],
        discriminatingEvidence: ['analysis/client-control.md'],
        clientFailureEvidence: ['analysis/console/captures.json'],
      },
    })
    expect(validateCausationLedger(ledger)).toEqual({ valid: true, errors: [] })
    expect(validateCausationLedger({ ...ledger, failureLayerEvidence: { runtimeEvidence: [] } }).errors)
      .toEqual(expect.arrayContaining([
        'resolved failureLayer requires discriminatingEvidence locators',
        'resolved failureLayer requires layer-specific evidence locators',
      ]))
  })

  it('rejects scalar evidence leaves while permitting failureLayerEvidence as a container', () => {
    const ledger = baseLedger({ expectedContractEvidence: 'requirements/supported-behavior.md' })
    expect(validateCausationLedger(ledger).errors)
      .toContain('all evidence fields must be arrays of valid string evidence locators')
  })
  it('requires an independent valid failure-layer result', () => {
    expect(validateCausationLedger(baseLedger({
      schemaVersion: 2,
      failureLayer: 'frontend-client',
      failureLayerEvidence: {
        runtimeEvidence: ['analysis/network/captures.json'],
        discriminatingEvidence: ['analysis/client-control.md'],
        clientFailureEvidence: ['analysis/console/events.json'],
      },
    })).valid).toBe(true)
    expect(validateCausationLedger(baseLedger({ failureLayer: 'browser-only' })).errors)
      .toContain('schemaVersion 1 failureLayer must be unresolved when present')
  })

  it('accepts a calibrated BCIN-shaped proximal mechanism without claiming regression', () => {
    const result = validateCausationLedger(baseLedger({ causalStatus: 'proximal-mechanism' }))
    expect(result.valid).toBe(true)
  })

  it.each([
    {
      scopeDomain: 'environment-config',
      evidenceField: 'environmentEvidence',
      missingError: 'environment-config scope requires environmentEvidence locators',
    },
    {
      scopeDomain: 'upgrade-migration',
      evidenceField: 'migrationEvidence',
      missingError: 'upgrade-migration scope requires migrationEvidence locators',
    },
    {
      scopeDomain: 'unsupported-capability',
      evidenceField: 'unsupportedCapabilityEvidence',
      missingError: 'unsupported-capability scope requires unsupportedCapabilityEvidence locators',
    },
  ])('requires domain-specific proof and observed evidence for $scopeDomain', ({
    evidenceField,
    missingError,
    scopeDomain,
  }) => {
    const withoutDomainProof = validateCausationLedger(baseLedger({
      scopeDomain,
      expectedContractEvidence: [],
    }))
    const withoutObservedProof = validateCausationLedger(baseLedger({
      scopeDomain,
      expectedContractEvidence: [],
      [evidenceField]: [`analysis/${evidenceField}.md`],
      observedFacts: [],
    }))
    const valid = validateCausationLedger(baseLedger({
      scopeDomain,
      expectedContractEvidence: [],
      [evidenceField]: [`analysis/${evidenceField}.md`],
    }))

    expect(withoutDomainProof.errors).toContain(missingError)
    expect(withoutObservedProof.errors)
      .toContain('resolved scope requires an observed fact with a substantive statement and evidence locator')
    expect(valid.valid).toBe(true)
  })

  it('requires evidenced trigger and guard stages for a proximal mechanism', () => {
    const result = validateCausationLedger(baseLedger({
      causalStatus: 'proximal-mechanism',
      mechanismChain: [],
    }))

    expect(result.errors).toEqual(expect.arrayContaining([
      'proximal mechanism requires an evidenced trigger mechanism step',
      'proximal mechanism requires an evidenced guard/business-logic mechanism step',
    ]))
  })

  it('rejects an affirmative introducing claim disguised as an observed fact', () => {
    const ledger = baseLedger({
      observedFacts: [{
        id: 'fact-1',
        statement: 'PR 10 introduced the failure.',
        evidence: ['inhouse/repro.png'],
      }],
    })

    expect(validateCausationLedger(ledger).errors)
      .toContain('observed facts cannot contain causal, regression, or change-attribution claims')
  })

  it.each([
    {
      override: { observedFacts: [{ id: 'fact-1', statement: 'Observed.\n## Injected', evidence: ['inhouse/repro.png'] }] },
      error: 'rendered statements and gaps must be single-line text without heading or control injection',
    },
    {
      override: { unknowns: ['The root cause is PR 10.'] },
      error: 'unknowns must be unresolved questions rather than affirmative claims',
    },
    {
      override: { candidateChanges: [{ url: 'not-a-url', role: 'related', evidence: ['analysis/candidate.md'] }] },
      error: 'candidate URL must be an absolute http(s) URL',
    },
    {
      override: { hypotheses: [{ id: 'hyp-1', statement: 'A possibility.', status: 'confirmed', evidence: ['analysis/hypothesis.md'] }] },
      error: 'invalid hypothesis status: confirmed',
    },
  ])('rejects unsafe renderer input: $error', ({ override, error }) => {
    expect(validateCausationLedger(baseLedger(override)).errors).toContain(error)
  })

  it('requires a strict real ISO date for an introducing candidate', () => {
    const original = provenRegressionLedger()
    const ledger = provenRegressionLedger({
      candidateChanges: [{ ...original.candidateChanges[0], mergeDate: '2026-02-30' }],
    })

    expect(validateCausationLedger(ledger).errors)
      .toContain('introducing candidate requires mergeDate in strict YYYY-MM-DD format')
  })

  it.each([
    { evidence: ['not a locator'] },
    { evidence: [123] },
    { evidence: [['analysis/nested.md']] },
  ])('requires every evidence entry to be a string locator: %j', ({ evidence }) => {
    const ledger = baseLedger({
      observedFacts: [{ id: 'fact-1', statement: 'The action fails.', evidence }],
    })

    expect(validateCausationLedger(ledger).errors)
      .toContain('all evidence fields must be arrays of valid string evidence locators')
  })

  it('requires distinct good and bad comparison artifacts', () => {
    const original = provenRegressionLedger()
    const shared = ['comparisons/same-build.txt']
    const ledger = provenRegressionLedger({
      equivalenceMatrix: {
        ...original.equivalenceMatrix,
        good: { ...original.equivalenceMatrix.good, evidence: shared },
        bad: { ...original.equivalenceMatrix.bad, evidence: shared },
      },
    })

    expect(validateCausationLedger(ledger).errors)
      .toContain('proven-regression requires distinct good and bad evidence artifacts')
  })

  it('requires distinct supported and falsified hypothesis artifacts', () => {
    const shared = ['tests/shared-result.txt']
    const ledger = provenRegressionLedger({
      hypotheses: [
        { id: 'hyp-1', statement: 'PR 10 changed persistence.', status: 'supported', evidence: shared },
        { id: 'hyp-2', statement: 'Settings changed.', status: 'falsified', evidence: shared },
      ],
    })

    expect(validateCausationLedger(ledger).errors)
      .toContain('established root cause requires distinct supported and falsified evidence artifacts')
  })

  it('rejects proven regression when the comparison is not equivalent', () => {
    const ledger = provenRegressionLedger({
      equivalenceMatrix: {
        ...provenRegressionLedger().equivalenceMatrix,
        same: {
          ...provenRegressionLedger().equivalenceMatrix.same,
          objectDataShape: false,
        },
      },
    })
    expect(validateCausationLedger(ledger).errors).toContain(
      'proven-regression requires equivalent good/bad action, object/data shape, flags/settings, and success criterion',
    )
  })

  it('rejects an established root cause that stops at a guard', () => {
    const ledger = provenRegressionLedger({
      mechanismChain: baseLedger().mechanismChain,
    })
    expect(validateCausationLedger(ledger).errors).toContain(
      'established root cause requires a persistence/output-consumer mechanism step',
    )
  })

  it('requires a discriminating test to link the supported cause to a falsified alternative', () => {
    const ledger = provenRegressionLedger({
      hypotheses: [
        { id: 'hyp-supported', statement: 'PR 10 caused it.', status: 'supported', evidence: ['diff.patch'] },
        { id: 'hyp-falsified', statement: 'Settings caused it.', status: 'falsified', evidence: ['settings.txt'] },
      ],
      discriminatingTests: [{
        id: 'test-unlinked',
        hypothesisIds: ['hyp-supported', 'missing-hypothesis'],
        outcome: 'The revert restores behavior.',
        evidence: ['revert.txt'],
      }],
    })
    expect(validateCausationLedger(ledger).errors).toContain(
      'established root cause requires a discriminating test linking distinct valid supported and falsified hypotheses',
    )
  })

  it('requires at least one falsified alternative before cause is established', () => {
    const ledger = provenRegressionLedger({
      hypotheses: provenRegressionLedger().hypotheses.filter((item) => item.status === 'supported'),
    })
    expect(validateCausationLedger(ledger).errors).toContain(
      'established root cause requires a discriminating test linking distinct valid supported and falsified hypotheses',
    )
  })

  it('requires product contract proof and distinct, valid hypothesis identities', () => {
    const ledger = provenRegressionLedger({
      expectedContractEvidence: ['TBD'],
      hypotheses: [
        { id: 'same-hypothesis', statement: 'PR 10 caused it.', status: 'supported', evidence: ['diff.patch'] },
        { id: 'same-hypothesis', statement: 'Settings caused it.', status: 'falsified', evidence: ['settings.txt'] },
        { id: 'TBD', statement: 'Another possibility.', status: 'viable', evidence: ['notes.txt'] },
      ],
      discriminatingTests: [{
        id: 'test-ambiguous',
        hypothesisIds: ['same-hypothesis', 'same-hypothesis'],
        outcome: 'One observation was recorded.',
        evidence: ['test.txt'],
      }],
    })

    expect(validateCausationLedger(ledger).errors).toEqual(expect.arrayContaining([
      'product-code scope requires an authoritative expected-contract evidence locator',
      'hypothesis id must use canonical lowercase hyphenated grammar',
      'hypothesis ids must be unique',
      'established root cause requires a discriminating test linking distinct valid supported and falsified hypotheses',
    ]))
  })

  it('rejects noncanonical hypothesis IDs and references instead of normalizing them', () => {
    const ledger = provenRegressionLedger({
      hypotheses: [
        { id: 'hyp-1', statement: 'PR 10 caused it.', status: 'supported', evidence: ['diff.patch'] },
        { id: ' HYP-1 ', statement: 'Settings caused it.', status: 'falsified', evidence: ['settings.txt'] },
      ],
      discriminatingTests: [{
        id: 'test-ambiguous',
        hypothesisIds: ['hyp-1', ' HYP-1 '],
        outcome: 'One observation was recorded.',
        evidence: ['test.txt'],
      }],
    })

    expect(validateCausationLedger(ledger).errors).toEqual(expect.arrayContaining([
      'hypothesis id must use canonical lowercase hyphenated grammar',
      'discriminating test hypothesisIds must reference canonical existing hypothesis ids',
      'established root cause requires a discriminating test linking distinct valid supported and falsified hypotheses',
    ]))
  })

  it.each([
    'Hyp-1',
    'hyp_1',
    'hyp 1',
    'hyp‑1',
    '1-hyp',
  ])('rejects noncanonical hypothesis id %j', (id) => {
    expect(validateCausationLedger(baseLedger({
      hypotheses: [{ id, statement: 'A possibility.', status: 'viable', evidence: ['notes/hypothesis.md'] }],
    })).errors).toContain('hypothesis id must use canonical lowercase hyphenated grammar')
  })

  it.each([
    'reporter says supported',
    'No contract evidence available',
  ])('rejects self-attested product contract evidence: %s', (evidence) => {
    const result = validateCausationLedger(baseLedger({
      expectedContractEvidence: [evidence],
    }))

    expect(result.errors).toContain(
      'product-code scope requires an authoritative expected-contract evidence locator',
    )
  })

  it.each([
    'https://docs.example/product-contract',
    'requirements/supported-behavior.md',
    'requirements/supported-behavior#contract',
    'src/contracts/supported-behavior:42',
  ])('accepts authoritative contract locator form: %s', (evidence) => {
    expect(validateCausationLedger(baseLedger({
      expectedContractEvidence: [evidence],
    })).errors).not.toContain(
      'product-code scope requires an authoritative expected-contract evidence locator',
    )
  })

  it.each([
    { observedFacts: [] },
    { observedFacts: [{ id: 'fact-placeholder', statement: 'TBD', evidence: ['unknown.'] }] },
    { observedFacts: [{ id: 'fact-self-attested', statement: 'It fails.', evidence: ['reporter reproduced it'] }] },
  ])('requires a substantive evidenced observation for product-code scope', ({ observedFacts }) => {
    const result = validateCausationLedger(baseLedger({ observedFacts }))

    expect(result.errors).toContain(
      'product-code scope requires an observed fact with a substantive statement and evidence',
    )
  })

  it('does not accept an unknown placeholder as a downstream mechanism trace', () => {
    const ledger = provenRegressionLedger({
      mechanismChain: [
        ...baseLedger().mechanismChain,
        { stage: 'persistence-output-consumer', statement: 'unknown', evidence: ['analysis/code-notes.md'] },
      ],
    })
    expect(validateCausationLedger(ledger).errors).toContain(
      'established root cause requires a persistence/output-consumer mechanism step',
    )
  })

  it('rejects blame-only introducing PR evidence', () => {
    const ledger = provenRegressionLedger({
      candidateChanges: [{
        url: 'https://github.example/pr/10',
        role: 'introducing',
        evidence: ['git blame src/guard.ts'],
      }],
    })
    const result = validateCausationLedger(ledger)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringContaining('introducing candidate requires mergeDate'),
      expect.stringContaining('first-bad-window evidence'),
      expect.stringContaining('parent diff'),
      expect.stringContaining('deployment evidence'),
      expect.stringContaining('counterfactual/differential evidence'),
    ]))
  })

  it('rejects an introducing role when regression history is not proven', () => {
    const introducing = provenRegressionLedger().candidateChanges
    const result = validateCausationLedger(baseLedger({ candidateChanges: introducing }))
    expect(result.errors).toContain('introducing candidate requires changeStatus proven-regression')
  })

  it('rejects an introducing role when the causal mechanism is not established', () => {
    const result = validateCausationLedger(provenRegressionLedger({ causalStatus: 'unproven' }))
    expect(result.errors).toContain('introducing candidate requires causalStatus established')
  })

  it('rejects placeholder proof evidence and outcomes', () => {
    const original = provenRegressionLedger()
    const ledger = provenRegressionLedger({
      equivalenceMatrix: {
        ...original.equivalenceMatrix,
        good: { ...original.equivalenceMatrix.good, outcome: 'TBD', evidence: ['N/A'] },
      },
      candidateChanges: [{
        ...original.candidateChanges[0],
        firstBadWindowEvidence: ['unknown'],
        counterfactualEvidence: ['unproven'],
      }],
    })
    expect(validateCausationLedger(ledger).errors).toEqual(expect.arrayContaining([
      expect.stringContaining('exact good/bad build, deployment, outcome, and evidence'),
      expect.stringContaining('first-bad-window evidence'),
      expect.stringContaining('counterfactual/differential evidence'),
    ]))
  })

  it('accepts equivalent A/B evidence and a fully traced introducing PR', () => {
    expect(validateCausationLedger(provenRegressionLedger())).toEqual({ valid: true, errors: [] })
  })

  it('rejects proven-regression when equivalenceMatrix.comparedTo is missing', () => {
    const { comparedTo: _comparedTo, ...matrix } = provenRegressionLedger().equivalenceMatrix
    const ledger = provenRegressionLedger({ equivalenceMatrix: matrix })
    expect(validateCausationLedger(ledger).errors).toContain(
      'proven-regression requires equivalenceMatrix.comparedTo customer-complaint-contract',
    )
  })

  it('rejects proven-regression when comparedTo is not the customer-complaint contract', () => {
    const ledger = provenRegressionLedger({
      equivalenceMatrix: {
        ...provenRegressionLedger().equivalenceMatrix,
        comparedTo: 'operator-fixture',
      },
    })
    expect(validateCausationLedger(ledger).errors).toContain(
      'proven-regression requires equivalenceMatrix.comparedTo customer-complaint-contract',
    )
  })
})

describe('assertPublishableArtifacts', () => {
  it('accepts an artifact-only draft with an explicit in-house reproduction decision', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: artifactOnlyCommentDraft(ledger),
      ledger,
    })).not.toThrow()
  })

  it.each([
    baseLedger(),
    provenRegressionLedger(),
  ])('accepts a valid investigation draft for unproven and proven ledgers', (ledger) => {
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger),
      ledger,
    })).not.toThrow()
  })

  it('accepts extra notes in Regression assessment when the ledger axes are present', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        assessmentSuffix: 'The root cause is unknown.',
      }),
      ledger,
    })).not.toThrow()
  })

  it('rejects a Regression assessment whose axes do not match the ledger', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        assessmentSuffix: '',
      }).replace('`scopeDomain`: `product-code`', '`scopeDomain`: `unresolved`'),
      ledger,
    })).toThrow(/regression assessment must project the ledger axes/)
  })

  it('requires failureLayer in Regression assessment for schemaVersion 2', () => {
    const ledger = baseLedger({
      schemaVersion: 2,
      failureLayer: 'unresolved',
      failureLayerEvidence: {
        runtimeEvidence: [],
        discriminatingEvidence: [],
        clientFailureEvidence: [],
        serverFailureEvidence: [],
        crossLayerEvidence: [],
      },
    })
    const markdown = reproducedCommentDraft(baseLedger())
    expect(() => assertPublishableArtifacts({ markdown, ledger }))
      .toThrow(/regression assessment must project the ledger axes/)
  })

  it('accepts a valid LF investigation draft after CRLF conversion', () => {
    const ledger = baseLedger()
    const markdown = reproducedCommentDraft(ledger).replaceAll('\n', '\r\n')
    expect(() => assertPublishableArtifacts({ markdown, ledger })).not.toThrow()
  })

  it('accepts the SAMPLE-1 reproduced-regression fixture for a proven-regression ledger', () => {
    expect(() => assertPublishableArtifacts({
      markdown: fixture('reproduced-regression.md'),
      ledger: provenRegressionLedger(),
    })).not.toThrow()
  })

  it.each([
    'This is a regression.',
    'The behavior regressed and is still regressing.',
    'The root cause is the guard.',
    'The guard caused the failure because it broke persistence.',
    'The failure is due to the request shape.',
    'This stems from commit abc123.',
    'Restart the service; the issue originates in commit abc123.',
    'The diff explains the symptom and is why reopening fails.',
    'The culprit is responsible for the failure.',
    'Commit abc123 introduced the behavior.',
    'Commit abc123 created the behavior.',
    'The change produced the failure.',
    'The failure is attributable to commit abc123.',
    'Responsibility lies with the request guard.',
    'This is the introducing change.',
    'The guard triggered the failure and led to data loss.',
    'The failure resulted from the patch.',
    'Use the old endpoint because the new request broke.',
    'Apply the patch that brought in the failure.',
    'This commit made the failure reproducible.',
  ])('rejects causal claim vocabulary outside Investigation result and Regression assessment: %s', (actualResult) => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, { actualResult }),
      ledger,
    })).toThrow(/causal claim vocabulary outside Investigation result and Regression assessment/)
  })

  it('rejects proven-regression when Investigation result says not a proven regression', () => {
    const ledger = provenRegressionLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** Reproduced in-house. This is **not a proven regression**.',
      }),
      ledger,
    })).toThrow(/Investigation result regression phrase must match changeStatus/)
  })

  it('rejects no-regression-evidence when Investigation result says proven regression', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** Reproduced in-house. This is a **proven regression**.',
      }),
      ledger,
    })).toThrow(/Investigation result regression phrase must match changeStatus/)
  })

  it('rejects Investigation result that states two regression classes', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** This is a **proven regression**. It is **not a proven regression**.',
      }),
      ledger,
    })).toThrow(/Investigation result must contain exactly one regression clarification/)
  })

  it('accepts matching investigation-result phrases for suspected-regression', () => {
    const ledger = baseLedger({ changeStatus: 'suspected-regression' })
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger),
      ledger,
    })).not.toThrow()
  })

  it('rejects Investigation result naming an introducing PR without an introducing candidate', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** Investigation finished. This is **not a proven regression**. The defect was introduced by https://github.com/mstr-kiai/mojojs/pull/3337.',
      }),
      ledger,
    })).toThrow(/Investigation result cannot name an introducing change without a validated introducing candidate/)
  })

  it('allows a GitHub pull URL outside Investigation result', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        nextChecks: '1. Compare https://github.com/mstr-kiai/mojojs/pull/3337 as a related change.',
      }),
      ledger,
    })).not.toThrow()
  })

  it('accepts Investigation result naming an introducing PR when the ledger has an introducing candidate', () => {
    const ledger = provenRegressionLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** Reproduced. This is a **proven regression**. The defect was introduced by https://github.com/mstr-kiai/mojojs/pull/10.',
      }),
      ledger,
    })).not.toThrow()
  })

  it('rejects a valid complaint lock whose Investigation result omits lock.primary', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: reproducedCommentDraft(ledger),
      ledger,
      lock: {
        schemaVersion: 1,
        primary: {
          surface: 'authoring',
          objectKind: 'grid',
          objectId: null,
          symptom: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
          evidence: ['ticket/description.md'],
        },
        secondary: [{
          surface: 'consumption',
          objectKind: 'field-group',
          objectId: '2B9B600F5D486487DD4E50A46B5C63B6',
          symptom: 'Submit highlights the whole Approval Comments column',
          evidence: ['ticket/description.md'],
        }],
      },
    })).toThrow(/Investigation result first paragraph must restate lock\.primary/)
  })

  it('accepts the eval-12 editor draft when the 11479 lock is supplied', () => {
    const ledger = baseLedger()
    expect(() => assertPublishableArtifacts({
      markdown: fixture('eval-12-bcda-11479-editor.md'),
      ledger,
      lock: {
        schemaVersion: 1,
        primary: {
          surface: 'authoring',
          objectKind: 'grid',
          objectId: null,
          symptom: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
          evidence: ['ticket/description.md'],
        },
        secondary: [{
          surface: 'consumption',
          objectKind: 'field-group',
          objectId: '2B9B600F5D486487DD4E50A46B5C63B6',
          symptom: 'Submit highlights the whole Approval Comments column',
          evidence: ['ticket/description.md'],
        }],
      },
    })).not.toThrow()
  })
})
