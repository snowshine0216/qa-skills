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

  it('drops the must-run star from a heading title', () => {
    expect(parseCaseHeadings('##### TC-02 [P1] ★ Save and reopen (Library-Report / authoring; automate: no)')).toEqual([{ id: 'TC-02', title: 'Save and reopen' }])
  })

  it('reads bullet cases (- or *) with optional priority and star, stripping the surface suffix', () => {
    const text = [
      '- TC-01 [P0] ★ Set "Remove from the report" in Workstation, "x" a chip in Library: object gone (Workstation-Application-Editor + Library-Report / authoring; automate: no: cross-app setup)',
      '* TC-02 [P2] Plain bullet',
      '  - TC-03 ★ Nested bullet (Library / consumption)',
      '- TC-04: Colon after the id',
    ].join('\n')
    expect(parseCaseHeadings(text)).toEqual([
      { id: 'TC-01', title: 'Set "Remove from the report" in Workstation, "x" a chip in Library: object gone' },
      { id: 'TC-02', title: 'Plain bullet' },
      { id: 'TC-03', title: 'Nested bullet' },
      { id: 'TC-04', title: 'Colon after the id' },
    ])
  })

  it('ignores bullets that only mention a case id, and coverage-table cells', () => {
    const text = [
      '- Covered by TC-01 and TC-02',
      '- TC-01, TC-06 cover the wrong-application trap',
      '- T01 is a task, not a case',
      '| ⚠ Setting read from the wrong application | High | Medium | TC-01, TC-06 |',
      '-TC-07 no space after the marker',
    ].join('\n')
    expect(parseCaseHeadings(text)).toEqual([])
  })

  it('keeps the first of two bullets with the same id', () => {
    expect(parseCaseHeadings('- TC-01 Same\n- TC-02 same\n- TC-01 Again\n- TC-03 Other')).toEqual([
      { id: 'TC-01', title: 'Same' }, { id: 'TC-02', title: 'same' }, { id: 'TC-03', title: 'Other' },
    ])
  })

  it('two different TC ids with the same cleaned title are two cases (never an alias)', () => {
    const text = '- TC-10 [P1] Export PDF (Library-Report / web)\n- TC-11 [P1] Export PDF (Library-Report / ios)'
    expect(parseCaseHeadings(text)).toEqual([{ id: 'TC-10', title: 'Export PDF' }, { id: 'TC-11', title: 'Export PDF' }])
  })

  it('only a T-id followed by a TC-id with the same title is an alias', () => {
    expect(parseCaseHeadings('##### TC-941601 X\n### T01 — X')).toEqual([{ id: 'TC-941601', title: 'X' }, { id: 'T01', title: 'X' }])
    expect(parseCaseHeadings('### T01 — X\n### T02 — X')).toEqual([{ id: 'T01', title: 'X' }, { id: 'T02', title: 'X' }])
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

  it('matches id-only cases (no title) by id and never by an empty title', () => {
    const out = matchCases([{ id: 'TC-01', title: null }, { id: 'TC-02', title: '' }], [{ id: 'TC-01', title: 'Smoke' }, { id: 'TC-09', title: '' }])
    expect(out.pairs.map((p) => [p.draft.id, p.approved.id, p.by])).toEqual([['TC-01', 'TC-01', 'id']])
    expect(out.draftOnly.map((c) => c.id)).toEqual(['TC-02'])
    expect(out.approvedOnly.map((c) => c.id)).toEqual(['TC-09'])
  })

  it('BCIN-6386 shape: 30 bullet draft cases vs heading plan cases, TC-30 deleted, TC-31..35 added', () => {
    const pad = (n) => `TC-${String(n).padStart(2, '0')}`
    const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
    const draftText = [
      '## Risks',
      '| Wrong application | High | Medium | TC-01, TC-06 |',
      '## Cases',
      ...range(1, 30).map((n) => `- ${pad(n)} [P${n % 3}] ${n % 2 ? '★ ' : ''}Draft case ${n} (Library-Report / authoring; automate: no: setup)`),
    ].join('\n')
    const planText = range(1, 35).filter((n) => n !== 30).map((n) => `##### ${pad(n)} [P1] ★ Plan case ${n} (Library-Report / authoring; automate: yes)\n\nSteps…`).join('\n')
    const draft = parseCaseHeadings(draftText)
    const approved = parseCaseHeadings(planText)
    expect([draft.length, approved.length]).toEqual([30, 34])
    const out = matchCases(draft, approved)
    expect(out.pairs).toHaveLength(29)
    expect(out.draftOnly.map((c) => c.id)).toEqual(['TC-30'])
    expect(out.approvedOnly.map((c) => c.id)).toEqual(['TC-31', 'TC-32', 'TC-33', 'TC-34', 'TC-35'])
  })

  it('pairs id-only cases by id alone: no title pairing for them (decision 1)', () => {
    const idOnly = (c) => c.id.startsWith('TC-')
    const out = matchCases(draft, [{ id: 'TC-07', title: 'Rename the derived element' }], { idOnly })
    expect(out.pairs).toEqual([])
    expect(out.draftOnly.map((c) => c.id)).toEqual(['TC-01', 'TC-02', 'TC-03'])
    expect(out.approvedOnly.map((c) => c.id)).toEqual(['TC-07'])
    const legacy = matchCases([{ id: 'T01', title: 'Smoke' }], [{ id: 'TC-941601', title: 'Smoke' }], { idOnly })
    expect(legacy.pairs.map((p) => p.by)).toEqual(['title'])
  })

  it('never matches one approved case twice by title', () => {
    const twins = [{ id: 'A', title: 'Same' }, { id: 'B', title: 'same' }]
    const out = matchCases(twins, [{ id: 'C', title: 'SAME' }])
    expect(out.pairs.map((p) => p.draft.id)).toEqual(['A'])
    expect(out.draftOnly.map((c) => c.id)).toEqual(['B'])
  })
})
