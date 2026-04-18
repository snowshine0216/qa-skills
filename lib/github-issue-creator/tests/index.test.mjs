import { describe, it, expect } from 'vitest'
import { fileIssuesForSuggestions, SKIP_REASONS } from '../index.mjs'

describe('SKIP_REASONS', () => {
  it('exposes the four canonical skip reasons as string constants', () => {
    expect(SKIP_REASONS).toEqual({
      NO_SUGGESTIONS: 'no-suggestions',
      GH_MISSING: 'gh-missing',
      AUTO_MODE: 'auto-mode',
      USER_DECLINED: 'user-declined',
    })
  })

  it('is frozen so consumers cannot mutate the canonical set', () => {
    expect(Object.isFrozen(SKIP_REASONS)).toBe(true)
  })
})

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
    expect(result.filed[0].dryRunCommand).toContain(`--title 'Fix one'`)
  })

  it('single-quote wraps dry-run args so $(...) and backticks cannot interpolate', async () => {
    const nasty = [{
      number: 1,
      title: 'Evil',
      meta: { category: 'reliability', severity: 'minor', suggested_issue_title: 'pwn $(rm -rf /) `whoami`' },
      body: 'b',
    }]
    const result = await fileIssuesForSuggestions(nasty, runContext, { selectionInput: '1', dryRun: true })
    const cmd = result.filed[0].dryRunCommand
    expect(cmd).toContain(`'pwn $(rm -rf /) \`whoami\`'`)
    expect(cmd).not.toMatch(/"pwn \$\(rm/)
  })

  it(`escapes embedded single quotes via '\\'' so the closing quote is not broken`, async () => {
    const titleWithApostrophe = [{
      number: 1,
      title: 'x',
      meta: { category: 'reliability', severity: 'minor', suggested_issue_title: `don't do this` },
      body: 'b',
    }]
    const result = await fileIssuesForSuggestions(titleWithApostrophe, runContext, { selectionInput: '1', dryRun: true })
    const cmd = result.filed[0].dryRunCommand
    expect(cmd).toContain(`'don'\\''t do this'`)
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
