import { describe, it, expect } from 'vitest'
import { buildXfAuditorInputs } from '../lib/buildXfAuditorInputs.mjs'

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
    expect(bundle.feature_keyword_bag).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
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
