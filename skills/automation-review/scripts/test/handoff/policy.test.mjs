import { describe, expect, it } from 'vitest'
import { AI_LABEL, DEFAULT_MAX_FIXES, fixPolicyOf, jiraConfigured, jiraFieldsOf } from '../../lib/handoff/policy.mjs'

describe('fixPolicyOf (SPEC-actions "Switches")', () => {
  it('reads mode and maxPerRun', () => {
    expect(fixPolicyOf({ handoff: { fix: { mode: 'approved-draft', maxPerRun: 2 } } })).toEqual({ mode: 'approved-draft', maxPerRun: 2 })
  })

  it('defaults to plan-only and at most 3 fixes per fire', () => {
    expect(DEFAULT_MAX_FIXES).toBe(3)
    expect(fixPolicyOf({})).toEqual({ mode: 'plan-only', maxPerRun: 3 })
    expect(fixPolicyOf({ handoff: { fix: { mode: 'approved-draft' } } })).toEqual({ mode: 'approved-draft', maxPerRun: 3 })
  })
})

describe('jiraFieldsOf: the ticket fields, ai-discovered always among the labels (Q1)', () => {
  it('adds ai-discovered when the labels miss it, keeping the configured ones', () => {
    expect(AI_LABEL).toBe('ai-discovered')
    expect(jiraFieldsOf({ handoff: { jira: { project: 'BCIN', issueType: 'Defect', labels: ['report-editor'] } } }))
      .toEqual({ project: 'BCIN', issueType: 'Defect', components: [], priority: null, assignee: null, labels: ['report-editor', 'ai-discovered'] })
  })

  it('keeps ai-discovered once when configured', () => {
    expect(jiraFieldsOf({ handoff: { jira: { labels: ['ai-discovered', 'x'] } } }).labels).toEqual(['ai-discovered', 'x'])
  })

  it('a profile without handoff.jira still files with ai-discovered (and nothing else guessed)', () => {
    expect(jiraFieldsOf({})).toEqual({ project: null, issueType: null, components: [], priority: null, assignee: null, labels: ['ai-discovered'] })
  })
})

describe('jiraConfigured: project and issue type set', () => {
  it.each([
    [{}, false],
    [{ handoff: { jira: { project: 'BCIN' } } }, false],
    [{ handoff: { jira: { issueType: 'Defect' } } }, false],
    [{ handoff: { jira: { project: 'BCIN', issueType: 'Defect' } } }, true],
  ])('%j → %s', (profile, expected) => expect(jiraConfigured(profile)).toBe(expected))
})
