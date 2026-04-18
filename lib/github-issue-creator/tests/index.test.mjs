import { describe, it, expect } from 'vitest'
import { fileIssuesForSuggestions } from '../index.mjs'

describe('fileIssuesForSuggestions — dry run', () => {
  const suggestions = [
    { number: 1, title: 'One', meta: { category: 'performance', severity: 'minor', suggested_issue_title: 'Fix one' }, body: 'body one' },
    { number: 2, title: 'Two', meta: { category: 'reliability', severity: 'significant', suggested_issue_title: 'Fix two' }, body: 'body two' },
  ]
  const runContext = { runId: 'R1', runReportRelPath: 'final_report.md' }

  it('honors GH_ISSUE_SELECTION_OVERRIDE and returns dry-run commands', async () => {
    const result = await fileIssuesForSuggestions(suggestions, runContext, {
      selectionInput: '1,2',
      dryRun: true,
    })
    expect(result.filed).toHaveLength(2)
    expect(result.failed).toHaveLength(0)
    expect(result.filed[0].title).toBe('Fix one')
    expect(result.filed[0].dryRunCommand).toContain('gh issue create')
    expect(result.filed[0].dryRunCommand).toContain('--title "Fix one"')
  })

  it('selection="none" files zero issues', async () => {
    const result = await fileIssuesForSuggestions(suggestions, runContext, {
      selectionInput: 'none',
      dryRun: true,
    })
    expect(result.filed).toEqual([])
  })

  it('out-of-range selections are silently dropped', async () => {
    const result = await fileIssuesForSuggestions(suggestions, runContext, {
      selectionInput: '99',
      dryRun: true,
    })
    expect(result.filed).toEqual([])
  })
})
