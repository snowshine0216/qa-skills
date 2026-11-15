import { describe, expect, it } from 'vitest'
import { linkedCaseFiles, matchCases, normalizeTitle, parseCaseHeadings } from '../../../lib/readers/skills/planMatch.mjs'

describe('parseCaseHeadings', () => {
  it('reads TC-xx and Txx headings with priority and a trailing surface parenthetical', () => {
    const text = [
      '##### TC-01 [P0] Moderator lists then purges a comment (Admin REST API / API workflow; automate: yes: harness)',
      'body',
      '### T01 — Running mode rejects both replacement commands',
      '#### TC-12 Plain title',
      '## Cases',
      '| TC-99 | not a heading |',
    ].join('\n')
    expect(parseCaseHeadings(text)).toEqual([
      { id: 'TC-01', title: 'Moderator lists then purges a comment' },
      { id: 'T01', title: 'Running mode rejects both replacement commands' },
      { id: 'TC-12', title: 'Plain title' },
    ])
  })

  it('treats a heading that repeats the previous title as an alias of the same case', () => {
    const text = '### T01 — Running mode rejects both commands\n\n##### TC-941601 [P1] Running mode rejects both commands (Library-Report / authoring; automate: no)\n### T02 — Next case'
    expect(parseCaseHeadings(text)).toEqual([{ id: 'T01', title: 'Running mode rejects both commands' }, { id: 'T02', title: 'Next case' }])
  })

  it('keeps the first of two headings with the same id', () => {
    expect(parseCaseHeadings('### TC-01 First\n### TC-01 Second')).toEqual([{ id: 'TC-01', title: 'First' }])
  })
})

describe('linkedCaseFiles', () => {
  it('lists distinct cases/*.md links and drops links that leave the folder', () => {
    const text = '[E2E](cases/r2-e2e.md) · [again](cases/r2-e2e.md) · [Fn](cases/functional.md#tc-01) · [up](cases/../../x.md) · [other](notes.md)'
    expect(linkedCaseFiles(text)).toEqual(['cases/r2-e2e.md', 'cases/functional.md'])
  })
})

describe('normalizeTitle', () => {
  it('ignores case, markdown, punctuation and spacing', () => {
    expect(normalizeTitle('  **Save**, reopen — and `run`!  ')).toBe('save reopen and run')
  })
})

describe('matchCases', () => {
  const draft = [
    { id: 'TC-01', title: 'Create a DE and save' },
    { id: 'TC-02', title: 'Rename the derived element' },
    { id: 'TC-03', title: 'Dropped by the reviewer' },
  ]

  it('matches by case id first', () => {
    const out = matchCases(draft, [{ id: 'TC-01', title: 'Create a derived element, apply and save' }])
    expect(out.pairs).toEqual([{ draft: draft[0], approved: { id: 'TC-01', title: 'Create a derived element, apply and save' }, by: 'id' }])
  })

  it('matches by normalized title when the id changed', () => {
    const out = matchCases(draft, [{ id: 'TC-07', title: 'rename the derived element.' }])
    expect(out.pairs).toEqual([{ draft: draft[1], approved: { id: 'TC-07', title: 'rename the derived element.' }, by: 'title' }])
  })

  it('leaves unmatched cases on each side', () => {
    const out = matchCases(draft, [{ id: 'TC-01', title: 'x' }, { id: 'TC-09', title: 'Added by the owner' }])
    expect(out.draftOnly.map((c) => c.id)).toEqual(['TC-02', 'TC-03'])
    expect(out.approvedOnly.map((c) => c.id)).toEqual(['TC-09'])
  })

  it('never matches one approved case twice by title', () => {
    const twins = [{ id: 'A', title: 'Same' }, { id: 'B', title: 'same' }]
    const out = matchCases(twins, [{ id: 'C', title: 'SAME' }])
    expect(out.pairs.map((p) => p.draft.id)).toEqual(['A'])
    expect(out.draftOnly.map((c) => c.id)).toEqual(['B'])
  })
})
