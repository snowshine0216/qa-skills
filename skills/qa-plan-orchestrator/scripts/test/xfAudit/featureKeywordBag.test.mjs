import { describe, it, expect } from 'vitest'
import { buildFeatureKeywordBag } from '../../lib/xfAudit/featureKeywordBag.mjs'
import { buildFeatureKeywordBagReport, FEATURE_KEYWORD_SOURCE_CAPS, FEATURE_KEYWORD_FINAL_CAP } from '../../lib/xfAudit/featureKeywordBag.mjs'

describe('buildFeatureKeywordBag — AC-INPUTS-1', () => {
  it('lowercases + alphanumeric-splits labels, components, phase1 keywords (string input)', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: 'shortcut convert',
    })
    expect(bag).toBeInstanceOf(Set)
    expect([...bag].sort()).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
  })

  it('accepts phase1Keywords as an array', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: ['shortcut', 'convert'],
    })
    expect([...bag].sort()).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
  })

  it('empty inputs → empty Set', () => {
    expect(buildFeatureKeywordBag({ jiraLabels: [], jiraComponents: [], phase1Keywords: '' }).size).toBe(0)
    expect(buildFeatureKeywordBag({ jiraLabels: [], jiraComponents: [], phase1Keywords: null }).size).toBe(0)
    expect(buildFeatureKeywordBag({}).size).toBe(0)
  })

  it('deduplicates tokens across sources', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['foo'],
      jiraComponents: ['foo-bar'],
      phase1Keywords: 'foo bar baz',
    })
    expect([...bag].sort()).toEqual(['bar', 'baz', 'foo'])
  })

  it('immutability: input arrays not mutated', () => {
    const labels = ['Personal-View']
    const components = ['BCDA']
    Object.freeze(labels)
    Object.freeze(components)
    expect(() => buildFeatureKeywordBag({
      jiraLabels: labels,
      jiraComponents: components,
      phase1Keywords: 'x',
    })).not.toThrow()
  })
})

describe('buildFeatureKeywordBagReport — enriched sources, caps, sorted output (spec red test #11)', () => {
  it('includes tokens from summary, description, draft text, coverage ledger (red #11)', () => {
    const report = buildFeatureKeywordBagReport({
      jiraLabels: [],
      jiraComponents: [],
      phase1Keywords: '',
      featureSummary: 'alphasummary',
      featureDescription: 'betadescription',
      draftMarkdown: 'gammadraft',
      coverageLedgerText: 'deltaledger',
    })
    expect(report.keywords).toEqual(['alphasummary', 'betadescription', 'deltaledger', 'gammadraft'])
  })

  it('emits sources_used in fixed source order with char_count + token_count_before_dedupe', () => {
    const report = buildFeatureKeywordBagReport({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: 'shortcut convert',
      featureSummary: 'open library',
      featureDescription: 'click button',
      draftMarkdown: 'plan body',
      coverageLedgerText: 'ledger row',
    })
    expect(report.sources_used.map(s => s.source)).toEqual([
      'jira_labels',
      'jira_components',
      'source_family_analysis',
      'feature_summary',
      'feature_description',
      'phase4b_draft',
      'coverage_ledger',
    ])
    for (const s of report.sources_used) {
      expect(typeof s.included).toBe('boolean')
      expect(typeof s.char_count).toBe('number')
      expect(typeof s.token_count_before_dedupe).toBe('number')
    }
  })

  it('truncates each source to its cap BEFORE tokenization', () => {
    const long = 'x'.repeat(50_000) + ' uniquetokenpastcap'
    const report = buildFeatureKeywordBagReport({
      jiraLabels: [], jiraComponents: [], phase1Keywords: '',
      featureSummary: '', featureDescription: '',
      draftMarkdown: long, coverageLedgerText: '',
    })
    // draft cap is 30_000; "uniquetokenpastcap" sits at offset > 50_000 and must be dropped.
    expect(report.keywords).not.toContain('uniquetokenpastcap')
  })

  it('exports FEATURE_KEYWORD_SOURCE_CAPS with the spec caps', () => {
    expect(FEATURE_KEYWORD_SOURCE_CAPS).toEqual({
      source_family_analysis: 20_000,
      feature_summary: 2_000,
      feature_description: 8_000,
      phase4b_draft: 30_000,
      coverage_ledger: 30_000,
    })
  })

  it('sorts the final bag and caps at 400 tokens', () => {
    expect(FEATURE_KEYWORD_FINAL_CAP).toBe(400)
    // generate >400 unique alphanumeric tokens
    const many = Array.from({ length: 500 }, (_, i) => `tok${i}`).join(' ')
    const report = buildFeatureKeywordBagReport({
      jiraLabels: [], jiraComponents: [], phase1Keywords: many,
      featureSummary: '', featureDescription: '', draftMarkdown: '', coverageLedgerText: '',
    })
    expect(report.keywords.length).toBe(400)
    expect(report.keywords).toEqual([...report.keywords].sort())
  })

  it('keeps decisive high-frequency feature terms beyond the old lexical 400-token cutoff', () => {
    const lexicalNoise = Array.from({ length: 420 }, (_, index) => `alpha${String(index).padStart(3, '0')}`)
    const report = buildFeatureKeywordBagReport({
      phase1Keywords: [...lexicalNoise, 'snapshot', 'subscription', 'snapshot', 'subscription', 'snapshot'].join(' '),
    })
    expect(report.keywords).toContain('snapshot')
    expect(report.keywords).toContain('subscription')
    expect(report.keywords).toEqual([...report.keywords].sort())
  })

  it('uses source priority before lexical order when selecting the capped set', () => {
    const analysisNoise = Array.from({ length: 400 }, (_, index) => `alpha${String(index).padStart(3, '0')}`).join(' ')
    const report = buildFeatureKeywordBagReport({
      jiraLabels: ['zebralabel'],
      phase1Keywords: analysisNoise,
    })
    expect(report.keywords).toContain('zebralabel')
    expect(report.keywords).not.toContain('alpha399')
    expect(report.keywords).toEqual([...report.keywords].sort())
  })

  it('legacy buildFeatureKeywordBag stays Set-shaped for back-compat', () => {
    // Uses multi-letter placeholders (not single-letter 'a'/'b'/'c') because
    // single-letter tokens like 'a' collide with the keyword-hygiene stopword set.
    const bag = buildFeatureKeywordBag({ jiraLabels: ['aa'], jiraComponents: ['bb'], phase1Keywords: 'cc' })
    expect(bag).toBeInstanceOf(Set)
    expect([...bag].sort()).toEqual(['aa', 'bb', 'cc'])
  })
})
