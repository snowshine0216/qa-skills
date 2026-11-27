// questionCount.mjs: the plan's open-questions count for the plan_round record (owner decision Q3). Pure.
// One open question = one top-level list item (numbered or bullet) under `## Open questions`.
// A "None…" item is the explicit-empty marker; an item marked **Answered** is not open. No section → null.
import { describe, expect, it } from 'vitest'
import { openQuestionCount } from '../../lib/metrics/questionCount.mjs'

const plan = (section) => ['# Plan', '', '## Context', '- Jira: BCIN-1', '', section, '', '## Assumptions', '- Q9 (x): y — owner', ''].join('\n')

describe('openQuestionCount', () => {
  it('counts the numbered open questions and ignores prose around them', () => {
    const text = plan('## Open questions\n\nAnswer here or in chat.\n\n1. First?\n2. Second?\n12. Twelfth?')
    expect(openQuestionCount(text)).toBe(3)
  })

  it('counts unnumbered bullet questions too', () => {
    expect(openQuestionCount(plan('## Open questions\n- Which variants?\n* Is there an SLA?\n+ Which URL?'))).toBe(3)
  })

  it('counts a wrapped or nested question once', () => {
    const text = plan('## Open questions\n1. Templates:\n   (a) linked?\n   - sub-point\n2. Second?')
    expect(openQuestionCount(text)).toBe(2)
  })

  it('excludes an item the plan marks **Answered**', () => {
    const text = plan('## Open questions\n22. Intended? **Answered 2026-11-20 (owner): limitation; record it.**\n23. Still open?')
    expect(openQuestionCount(text)).toBe(1)
  })

  it('gives 0 for an empty section', () => {
    expect(openQuestionCount(plan('## Open questions'))).toBe(0)
  })

  it('gives 0 for the explicit none markers real plans use', () => {
    expect(openQuestionCount(plan('## Open questions\n- None.'))).toBe(0)
    expect(openQuestionCount(plan('## Open questions\n- None open: Q1 to Q11 are answered in Assumptions.'))).toBe(0)
    expect(openQuestionCount(plan('## Open questions\n- None — all questions answered.'))).toBe(0)
    expect(openQuestionCount(plan('## Open questions\n_(none left)_'))).toBe(0)
  })

  it('does not count list items of other sections', () => {
    expect(openQuestionCount(plan('## Open questions\n1. Only one?'))).toBe(1)
  })

  it('gives null when the plan has no open-questions section', () => {
    expect(openQuestionCount(plan('## Scope\n- In: x'))).toBeNull()
  })

  it('gives null for absent or non-text input', () => {
    expect(openQuestionCount(undefined)).toBeNull()
    expect(openQuestionCount(null)).toBeNull()
    expect(openQuestionCount(42)).toBeNull()
  })
})
