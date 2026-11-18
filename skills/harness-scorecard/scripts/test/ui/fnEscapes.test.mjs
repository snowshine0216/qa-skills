// New feature test → Escapes section and the escape queue cards (SPEC-stage-3 §3, §6). Pure HTML.
import { describe, expect, it } from 'vitest'
import { escapeSection, STEP_WORDS } from '../../../ui/js/render/fnEscapes.js'
import { renderQueue } from '../../../ui/js/render/queue.js'

const ZERO = { plan: 0, run: 0, misclassified: 0, filing: 0, 'out-of-reach': 0, 'not-given': 0 }
const ESCAPES = {
  counts: { candidates: 1, confirmed: 3, customer: 2, rejected: 1 },
  weekly: [
    { week: '2026-11-02', recall: { k: 1, n: 3, pending: 0 }, byStep: { ...ZERO, plan: 1, 'not-given': 1 } },
    { week: '2026-11-09', recall: { k: 0, n: 0, pending: 2 }, byStep: { ...ZERO } },
  ],
  list: [
    { key: 'BCIN-9', feature: 'BCIN-100', created: '2026-11-10', missedAt: 'run', code: 'E1', customer: true, labelInJira: false, reason: 'The run <skipped> it' },
    { key: 'BCIN-5', feature: 'BCIN-100', created: '2026-11-02', missedAt: 'not-given', code: null, customer: false, labelInJira: true, reason: null },
  ],
  codebook: { signed: false, confirmed: 3, target: 10 },
}

describe('Escapes section: counts and codebook line', () => {
  const html = escapeSection(ESCAPES)
  it('shows the three headline counts', () => {
    expect(html).toMatch(/Escape candidates waiting<\/dt><dd>1</)
    expect(html).toMatch(/Confirmed escapes<\/dt><dd>3</)
    expect(html).toMatch(/Customer escapes<\/dt><dd>2</)
  })
  it('says the codebook is not signed yet, with k of about 10', () => {
    expect(html).toContain('Codebook: not yet (3 of about 10 confirmed escapes)')
  })
})

describe('Escapes by week', () => {
  const html = escapeSection(ESCAPES)
  it('one row per week with recall as k/n and %, or a dash with nothing settled', () => {
    expect(html).toContain('Escapes by week')
    expect(html).toMatch(/2026-11-02[\s\S]*?1\/3[\s\S]*?33%/)
    expect(html).toMatch(/2026-11-09[\s\S]*?0\/0[\s\S]*?2 pending/)
  })
  it('a stacked bar per week, one colored segment per step with a text alternative', () => {
    expect(html).toMatch(/class="step-bar"[^>]*role="img"[^>]*aria-label="Week of 2026-11-02: 2 confirmed escapes · Not in the plan 1 · Not given 1"/)
    expect(html).toContain('class="step-seg step-plan" style="width:50%"')
    expect(html).toContain('aria-label="Week of 2026-11-09: no confirmed escapes"')
  })
  it('a legend names every step', () => {
    Object.values(STEP_WORDS).forEach((words) => expect(html).toContain(words))
    expect(Object.values(STEP_WORDS)).toEqual(['Not in the plan', 'Run passed or skipped it', 'Run misclassified it', 'Found but not filed', 'Out of reach', 'Not given'])
  })
})

describe('Confirmed escapes list', () => {
  const html = escapeSection(ESCAPES)
  it('Jira-linked key, feature, created, missed at in words, code or a dash, customer chip, label status, escaped reason', () => {
    expect(html).toContain('href="https://strategyagile.atlassian.net/browse/BCIN-9"')
    expect(html).toMatch(/BCIN-9<\/a>[\s\S]*?BCIN-100[\s\S]*?2026-11-10[\s\S]*?Run passed or skipped it[\s\S]*?E1[\s\S]*?customer[\s\S]*?not yet[\s\S]*?The run &lt;skipped&gt; it/)
    expect(html).toMatch(/BCIN-5<\/a>[\s\S]*?Not given[\s\S]*?—[\s\S]*?yes/)
  })
  it('a Won\'t Fix escape (counted: false) is tagged beside its key; a counted one is not', () => {
    const list = [{ ...ESCAPES.list[0], counted: false }, { ...ESCAPES.list[1], counted: true }]
    const out = escapeSection({ ...ESCAPES, list })
    expect(out).toMatch(/BCIN-9<\/a>[^<]*<button[\s\S]*?<\/button>\s*<span class="stage-tag">Won't Fix, not counted<\/span><\/th>/)
    expect(out.match(/Won't Fix, not counted/g)).toHaveLength(1)
  })
  it('says so when there is none', () => {
    expect(escapeSection({ ...ESCAPES, list: [], weekly: [] })).toContain('No confirmed escapes yet.')
  })
  it('renders nothing before the data exists', () => {
    expect(escapeSection(undefined)).toBe('')
  })
})

describe('escape queue cards', () => {
  const steps = [['missed-plan', 'Missed: not in the plan'], ['missed-run', 'Missed: run passed or skipped it'], ['missed-misclassified', 'Missed: run misclassified it'],
    ['missed-filing', 'Missed: found but not filed'], ['out-of-reach', 'Out of reach']].map(([id, label]) => ({ id, label }))
  const candidate = { id: 'escape-candidate:defect:BCIN-7', kind: 'escape-candidate', rowId: 'defect:BCIN-7', title: 'BCIN-7', customer: true, feature: 'BCIN-100',
    question: 'Did the AI miss this defect?', detail: 'Feature BCIN-100 · created 2026-11-10', answers: [...steps, { id: 'not-escape', label: 'Not an escape' }] }
  const retry = { id: 'escape-label-retry:defect:BCIN-9', kind: 'escape-label-retry', rowId: 'defect:BCIN-9', title: 'BCIN-9', customer: false,
    question: 'The ai-missed label is not in Jira yet.', detail: 'not written (preview)', answers: [{ id: 'retry', label: 'Retry' }] }

  it('a candidate card: kind tag, Jira-linked key, customer chip, a reason box and six answers', () => {
    const html = renderQueue([candidate])
    expect(html).toContain('Escape candidate')
    expect(html).toContain('href="https://strategyagile.atlassian.net/browse/BCIN-7"')
    expect(html).toContain('chip-fail">customer</span>')
    expect(html).toMatch(/<textarea[^>]*data-reason-for="escape-candidate:defect:BCIN-7"/)
    expect(html.match(/data-item="escape-candidate:defect:BCIN-7"/g)).toHaveLength(6)
  })
  it('a Retry card says the label is not in Jira yet, with no customer chip', () => {
    const html = renderQueue([retry])
    expect(html).toContain('Label not in Jira yet')
    expect(html).toMatch(/data-answer="retry"[^>]*>Retry<\/button>/)
    expect(html).not.toContain('>customer<')
  })
  it('a Retry card records nothing, so it has no reason box; other cards keep "Reason (required)"', () => {
    const html = renderQueue([retry])
    expect(html).not.toContain('<textarea')
    expect(html).not.toContain('Reason (required)')
    expect(renderQueue([candidate])).toContain('Reason (required)')
  })
})

describe('retired codes and escapes by week and code', () => {
  const codebook = { signed: true, confirmed: 3, target: 10, codes: [{ code: 'stale-plan', label: 'Stale plan' }, { code: 'env-gap', label: 'Environment gap' }] }
  const weeklyByCode = [
    { week: '2026-11-02', byCode: { 'stale-plan': 1, 'env-gap': 0, 'code-retired': 1, 'not-coded': 2 } },
    { week: '2026-11-09', byCode: { 'stale-plan': 0, 'env-gap': 0, 'code-retired': 0, 'not-coded': 0 } },
  ]
  const list = [{ ...ESCAPES.list[0], code: 'gone', codeRetired: true }, ESCAPES.list[1]]
  const html = escapeSection({ ...ESCAPES, codebook, weeklyByCode, list })

  it('a retired code reads "<code> (retired)" in the list', () => {
    expect(html).toContain('gone (retired)')
  })
  it('a second table "Escapes by week and code" with stacked bars and a legend of code labels', () => {
    expect(html).toContain('Escapes by week and code')
    expect(html).toMatch(/aria-label="Week of 2026-11-02: 4 confirmed escapes · Stale plan 1 · Code retired 1 · Not coded 2"/)
    expect(html).toContain('class="step-seg code-c0" style="width:25%"')
    expect(html).toContain('class="step-seg code-retired" style="width:25%"')
    expect(html).toContain('class="step-seg code-not-coded" style="width:50%"')
    expect(html).toContain('aria-label="Week of 2026-11-09: no confirmed escapes"')
    ;['Stale plan', 'Environment gap', 'Code retired', 'Not coded'].forEach((words) => expect(html).toMatch(new RegExp(`aria-hidden="true"></i>${words}<`)))
  })
  it('no by-code table before a codebook is signed', () => {
    expect(escapeSection(ESCAPES)).not.toContain('Escapes by week and code')
  })
})
