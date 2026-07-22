import { describe, it, expect } from 'vitest'
import { buildXfAuditorInputs } from '../../lib/xfAudit/buildXfAuditorInputs.mjs'

const CTX = {
  issueKey: 'BCDA-9155',
  jiraSummary: 'Convert shortcut to bookmark',
  jiraDescription: 'When user does X then Y',
  jiraLabels: ['Personal-View'],
  jiraComponents: ['BCDA'],
  draftMarkdown: '# QA Plan\n\n## Explicit Exclusions\n- out-of-scope item\n\n## End\n',
  coverageLedgerText: 'ledger content',
  priorXfAuditJson: null,
  phase1Keywords: 'shortcut convert',
}

describe('buildXfAuditorInputs — AC-INPUTS-6, AC-INPUTS-8', () => {
  it('returns the §6.2 bundle shape', () => {
    const bundle = buildXfAuditorInputs(CTX)
    expect(bundle.issue_key).toBe('BCDA-9155')
    expect(bundle.jira_summary).toBe('Convert shortcut to bookmark')
    expect(bundle.jira_description).toBe('When user does X then Y')
    expect(bundle.jira_labels).toEqual(['Personal-View'])
    expect(bundle.jira_components).toEqual(['BCDA'])
    expect(bundle.out_of_scope_section).toBe('- out-of-scope item\n')
    expect(bundle.coverage_ledger_text).toBe('ledger content')
    // Now includes tokens from summary, description, draftMarkdown, and coverageLedgerText
    expect(bundle.feature_keyword_bag).toEqual(expect.arrayContaining(['bcda', 'convert', 'personal', 'shortcut', 'view']))
  })

  it('serializes keyword_bag as sorted alphabetical array (NOT Set, NOT insertion-order)', () => {
    const bundle = buildXfAuditorInputs(CTX)
    expect(Array.isArray(bundle.feature_keyword_bag)).toBe(true)
    const sorted = [...bundle.feature_keyword_bag].sort()
    expect(bundle.feature_keyword_bag).toEqual(sorted)
  })

  it('determinism: identical ctx → byte-identical JSON', () => {
    const a = JSON.stringify(buildXfAuditorInputs(CTX))
    const b = JSON.stringify(buildXfAuditorInputs(CTX))
    expect(a).toBe(b)
  })

  it('null coverageLedgerText → null in bundle (eval mode tolerance)', () => {
    const bundle = buildXfAuditorInputs({ ...CTX, coverageLedgerText: null })
    expect(bundle.coverage_ledger_text).toBeNull()
  })

  it('immutability: input ctx not mutated', () => {
    const before = JSON.stringify(CTX)
    buildXfAuditorInputs(CTX)
    expect(JSON.stringify(CTX)).toBe(before)
  })
})

describe('buildXfAuditorInputs — threaded enriched sources (spec § Feature Keyword Bag Enrichment)', () => {
  it('threads featureSummary, featureDescription, draftMarkdown, coverageLedgerText into keyword bag', () => {
    const bundle = buildXfAuditorInputs({
      issueKey: 'X-1',
      jiraSummary: 'alphasummary',
      jiraDescription: 'betadescription',
      jiraLabels: [],
      jiraComponents: [],
      draftMarkdown: '# Plan\n\ngammadraft\n',
      coverageLedgerText: 'deltaledger',
      priorXfAuditJson: null,
      phase1Keywords: 'epsilonphase1',
    })
    expect(bundle.feature_keyword_bag).toEqual(
      expect.arrayContaining(['alphasummary', 'betadescription', 'deltaledger', 'epsilonphase1', 'gammadraft'])
    )
  })

  it('exposes feature_keyword_bag_report when requested', () => {
    const bundle = buildXfAuditorInputs({
      issueKey: 'X-1', jiraSummary: '', jiraDescription: '',
      jiraLabels: [], jiraComponents: [],
      draftMarkdown: 'plan body',
      coverageLedgerText: null, priorXfAuditJson: null,
      phase1Keywords: null,
    })
    expect(bundle.feature_keyword_bag_report).toBeDefined()
    expect(bundle.feature_keyword_bag_report.sources_used.map(s => s.source))
      .toEqual([
        'jira_labels', 'jira_components', 'source_family_analysis',
        'feature_summary', 'feature_description', 'phase4b_draft', 'coverage_ledger',
      ])
  })
})
