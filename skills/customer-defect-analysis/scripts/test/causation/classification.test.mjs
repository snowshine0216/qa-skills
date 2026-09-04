import { describe, expect, it } from 'vitest'
import {
  CHANGE_STATUSES,
  SCOPE_DOMAINS,
  classifyEvidence,
} from '../../lib/causation/classification.mjs'
import { isSubstantiveEvidenceValue } from '../../lib/causation/evidence-values.mjs'

function equivalentCustomerContractComparison(overrides = {}) {
  return {
    equivalent: true,
    comparedTo: 'customer-complaint-contract',
    good: { build: '26.05.100', deployment: 'prod-a', outcome: 'passes', evidence: ['good.png'] },
    bad: { build: '26.06.100', deployment: 'prod-b', outcome: 'fails', evidence: ['bad.png'] },
    same: {
      action: true,
      objectDataShape: true,
      flagsSettings: true,
      successCriterion: true,
    },
    ...overrides,
  }
}

describe('isSubstantiveEvidenceValue', () => {
  it.each([
    'TBC',
    'TBA',
    'not known',
    'not determined',
    'unavailable',
    'missing',
    'no evidence',
  ])('rejects expanded placeholder %j', (placeholder) => {
    expect(isSubstantiveEvidenceValue(placeholder)).toBe(false)
  })
})

describe('classifyEvidence', () => {
  it('leaves product-code versus unsupported capability unresolved for in-house reproduction alone', () => {
    expect(classifyEvidence({ inhouseReproduced: true })).toEqual({
      scopeDomain: 'unresolved',
      changeStatus: 'unresolved',
    })
  })

  it('keeps product scope independent from regression history', () => {
    expect(classifyEvidence({
      inhouseReproduced: true,
      expectedContractEvidence: ['requirements/supported-behavior.md'],
    })).toEqual({
      scopeDomain: 'product-code',
      changeStatus: 'no-regression-evidence',
    })
  })

  it('accepts another authoritative supported-behavior source as product contract evidence', () => {
    expect(classifyEvidence({
      inhouseReproduced: true,
      supportedBehaviorEvidence: ['published-support-matrix.md'],
    }).scopeDomain).toBe('product-code')
  })

  it.each([
    { expectedContractEvidence: ['reporter says supported'] },
    { supportedBehaviorEvidence: ['the team expects this to work'] },
  ])('requires locator-shaped product contract evidence: %j', (evidence) => {
    expect(classifyEvidence(evidence).scopeDomain).toBe('unresolved')
  })

  it('does not turn an unsupported in-house reproduction into a regression', () => {
    expect(classifyEvidence({
      inhouseReproduced: true,
      unsupportedCapabilityEvidence: ['requirements/support-matrix.md'],
    })).toEqual({
      scopeDomain: 'unsupported-capability',
      changeStatus: 'no-regression-evidence',
    })
  })

  it('requires an equivalent good/bad comparison for a proven regression', () => {
    const withoutEquivalentControl = classifyEvidence({
      inhouseReproduced: true,
      regressionAlleged: true,
      goodBadComparison: { equivalent: false },
    })
    const withEquivalentControl = classifyEvidence({
      inhouseReproduced: true,
      regressionAlleged: true,
      goodBadComparison: equivalentCustomerContractComparison(),
    })

    expect(withoutEquivalentControl.changeStatus).toBe('suspected-regression')
    expect(withEquivalentControl.changeStatus).toBe('proven-regression')
  })

  it('does not treat a complete good/bad matrix as proven-regression without customer-complaint-contract comparedTo', () => {
    const { comparedTo: _comparedTo, ...withoutComparedTo } = equivalentCustomerContractComparison()
    expect(classifyEvidence({
      inhouseReproduced: true,
      regressionAlleged: true,
      goodBadComparison: withoutComparedTo,
    }).changeStatus).toBe('suspected-regression')
  })

  it('does not accept a bare equivalent boolean as regression proof', () => {
    expect(classifyEvidence({
      inhouseReproduced: true,
      regressionAlleged: true,
      goodBadComparison: { equivalent: true },
    }).changeStatus).toBe('suspected-regression')
  })

  it('fails closed when scope and comparison evidence contain only placeholders', () => {
    expect(classifyEvidence({
      expectedContractEvidence: ['TBD'],
      regressionAlleged: true,
      goodBadComparison: {
        equivalent: true,
        good: { build: 'TBD', deployment: 'unknown', outcome: 'N/A', evidence: ['TBD'] },
        bad: { build: 'unknown', deployment: 'N/A', outcome: 'unproven', evidence: ['unknown'] },
        same: {
          action: true,
          objectDataShape: true,
          flagsSettings: true,
          successCriterion: true,
        },
      },
    })).toEqual({
      scopeDomain: 'unresolved',
      changeStatus: 'suspected-regression',
    })
  })

  it.each([
    'unknown.',
    'TBD pending confirmation',
    'TBC',
    'TBA',
    'not available',
    'not yet available.',
    'not known',
    'not determined',
    'unavailable',
    'missing',
    'no evidence',
    'pending',
    'pending confirmation...',
    'awaiting confirmation',
    'to be determined',
    'TODO',
    '?',
    '-',
  ])('does not treat placeholder variant %j as evidence', (placeholder) => {
    expect(classifyEvidence({
      expectedContractEvidence: [placeholder],
    })).toEqual({
      scopeDomain: 'unresolved',
      changeStatus: 'unresolved',
    })
  })

  it('records upgrade or migration as scope, not regression proof', () => {
    expect(classifyEvidence({
      migrationEvidence: ['analysis/metadata-transformation.md'],
      regressionAlleged: true,
    })).toEqual({
      scopeDomain: 'upgrade-migration',
      changeStatus: 'suspected-regression',
    })
  })

  it('classifies customer-only environment evidence without inventing regression history', () => {
    expect(classifyEvidence({
      customerOnly: true,
      environmentEvidence: ['customer-config-diff.md'],
    })).toEqual({
      scopeDomain: 'environment-config',
      changeStatus: 'no-regression-evidence',
    })
  })

  it.each([
    { customerOnly: true },
    { customerOnly: true, environmentEvidence: ['reporter says customer-only'] },
    { environmentEvidence: ['analysis/customer-config-diff.md'] },
  ])('keeps environment scope unresolved without both customer-only and captured evidence: %j', (evidence) => {
    expect(classifyEvidence(evidence).scopeDomain).toBe('unresolved')
  })

  it.each([
    { migrationEvidence: ['metadata transformation changed the object'] },
    { unsupportedCapabilityEvidence: ['support matrix excludes this behavior'] },
  ])('keeps non-locator scope evidence unresolved: %j', (evidence) => {
    expect(classifyEvidence(evidence).scopeDomain).toBe('unresolved')
  })

  it('classifies an upgrade-migration regression only with a complete equivalent comparison', () => {
    expect(classifyEvidence({
      migrationEvidence: ['metadata-transform.log'],
      regressionAlleged: true,
      goodBadComparison: equivalentCustomerContractComparison({
        good: { build: '26.05.100', deployment: 'pre-upgrade', outcome: 'passes', evidence: ['good.png'] },
        bad: { build: '26.06.100', deployment: 'post-upgrade', outcome: 'fails', evidence: ['bad.png'] },
      }),
    })).toEqual({
      scopeDomain: 'upgrade-migration',
      changeStatus: 'proven-regression',
    })
  })

  it('returns unresolved for contradictory customer-only and in-house evidence', () => {
    expect(classifyEvidence({
      customerOnly: true,
      environmentEvidence: ['analysis/customer-config-diff.md'],
      inhouseReproduced: true,
      expectedContractEvidence: ['requirements.md'],
    }).scopeDomain).toBe('unresolved')
  })

  it('returns unresolved when contract evidence conflicts on supported capability', () => {
    expect(classifyEvidence({
      unsupportedCapabilityEvidence: ['support-matrix.md'],
      expectedContractEvidence: ['requirements.md'],
    }).scopeDomain).toBe('unresolved')
  })

  it('exports the closed vocabularies used by the ledger', () => {
    expect(SCOPE_DOMAINS).toEqual([
      'product-code',
      'upgrade-migration',
      'environment-config',
      'unsupported-capability',
      'unresolved',
    ])
    expect(CHANGE_STATUSES).toEqual([
      'proven-regression',
      'suspected-regression',
      'no-regression-evidence',
      'unresolved',
    ])
  })
})
