import { describe, it, expect } from 'vitest'
import { buildIssueBody } from '../issueBodyBuilder.mjs'

const suggestion = {
  number: 1,
  title: 'Stage 7 dominates wall clock',
  meta: {
    category: 'performance',
    severity: 'significant',
    suggested_issue_title: 'qa-browser-test — batch scenario dispatch',
  },
  body: '**Finding:** foo\n**Suggestion:** bar',
}
const runContext = { runId: 'BCIN-2681', runReportRelPath: 'output/qa-browser-test/BCIN-2681/final_report.md' }

describe('buildIssueBody', () => {
  it('uses suggested_issue_title for the GitHub issue title', () => {
    const { title } = buildIssueBody(suggestion, runContext)
    expect(title).toBe('qa-browser-test — batch scenario dispatch')
  })

  it('body includes finding, suggestion, and run context link', () => {
    const { body } = buildIssueBody(suggestion, runContext)
    expect(body).toContain('**Finding:** foo')
    expect(body).toContain('**Suggestion:** bar')
    expect(body).toContain('BCIN-2681')
    expect(body).toContain('final_report.md')
    expect(body).toContain('Severity: significant')
    expect(body).toContain('Category: performance')
  })

  it('labels include enhancement + category + severity', () => {
    const { labels } = buildIssueBody(suggestion, runContext)
    expect(labels).toEqual(expect.arrayContaining(['enhancement', 'category/performance', 'severity/significant']))
  })

  it('truncates titles over 70 chars', () => {
    const longTitle = 'x'.repeat(100)
    const s = { ...suggestion, meta: { ...suggestion.meta, suggested_issue_title: longTitle } }
    const { title } = buildIssueBody(s, runContext)
    expect(title.length).toBeLessThanOrEqual(70)
  })

  it('truncated titles end with an ellipsis', () => {
    const longTitle = 'x'.repeat(100)
    const s = { ...suggestion, meta: { ...suggestion.meta, suggested_issue_title: longTitle } }
    const { title } = buildIssueBody(s, runContext)
    expect(title.endsWith('…')).toBe(true)
    expect(title.length).toBe(70)
  })

  it('falls back to suggestion.title when suggested_issue_title is absent', () => {
    const s = { ...suggestion, meta: { category: 'performance', severity: 'minor' } }
    const { title } = buildIssueBody(s, runContext)
    expect(title).toBe(suggestion.title)
  })
})
