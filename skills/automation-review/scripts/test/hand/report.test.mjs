// HAND-REPORT.md in the Test Bot contract format, read back from the markdown itself: every check is
// one row carrying its TC ids and the verdict of the hand result.
import { describe, expect, it } from 'vitest'
import { HAND_REPORT_FILE, handReportMarkdown } from '../../lib/hand/report.mjs'
import { handReportRows, handReportWhen, tcVerdicts } from './handReportRows.mjs'

const RUN = 'synth:2026-11-18'
const id = (tc, run = RUN) => `${run}:wdio-jenkins:Cluster_WDIO:${tc}`
const result = (tc, over = {}) => ({
  caseId: id(tc), tcId: tc, slug: `s_${tc}`, origin: 'run', siblings: [], status: 'checked',
  verdict: 'PASS', class: null, when: '2026-11-19', jira: null, notes: 'Passed 3/3 by hand.', errors: [], violations: [], ...over,
})
const RESULTS = [
  result('TC1001_01', { verdict: 'FAIL PRODUCT', class: 'PRODUCT', jira: 'BCIN-10526', notes: 'Total | wrong\non every attempt.', siblings: [{ caseId: id('TC1001_02'), tcId: 'TC1001_02' }, { caseId: id('TC1001_01', 'synth:2026-11-15'), tcId: 'TC1001_01' }] }),
  result('TC2002'),
  result('TC3003', { verdict: 'FAIL SCRIPT', class: 'SCRIPT', notes: 'Selector is stale.' }),
  result('TC4004', { status: 'unresolved', verdict: 'BLOCKED (unresolved openUrl)', notes: '' }),
  result('TC5005', { status: 'scope-violation', verdict: 'INCONCLUSIVE (scope violation)', agentVerdict: 'PASS', violations: [{ step: 3, action: "save('x')" }] }),
  result('TC6006', { status: 'invalid-output', verdict: 'INCONCLUSIVE (invalid output: when: must be YYYY-MM-DD)', notes: '' }),
  result('BCIN-7_04', { status: 'no-output', verdict: 'INCONCLUSIVE (no output)', notes: '' }),
]
const md = () => handReportMarkdown({ title: 'Synth', runId: RUN, when: '2026-11-19', results: RESULTS })

describe('handReportMarkdown', () => {
  it('has the When line and the contract table header', () => {
    expect(HAND_REPORT_FILE).toBe('hand/HAND-REPORT.md')
    expect(md()).toContain('**When:** 2026-11-19')
    expect(md()).toContain('| Case | IDs | Verdict | Class | Notes |')
  })

  it('one row per check, siblings listed with the representative and marked inherited', () => {
    const row = md().split('\n').find((l) => l.startsWith('| A |'))
    expect(row).toBe('| A | TC1001_01, TC1001_02 (inherited) | FAIL PRODUCT | PRODUCT | Total / wrong on every attempt. BCIN-10526. TC1001_02 inherits this verdict; also settles the open call ' + `${id('TC1001_01', 'synth:2026-11-15')}. |`)
  })

  it('Class is the class on a FAIL and an em dash otherwise; voided checks say why', () => {
    const rows = md().split('\n').filter((l) => /^\| [A-Z] \|/.test(l))
    expect(rows.map((r) => r.split(' | ')[3])).toEqual(['PRODUCT', '—', 'SCRIPT', '—', '—', '—', '—'])
    expect(rows[4]).toContain('Voided by the scope audit: 1 action outside the allowed list (the agent said PASS)')
  })

  it('cleans the agent notes (no markdown link, image or HTML characters) and caps them at 300 characters', () => {
    const notes = `See ![x](http://evil.test/a.png) <img src=x> [link](http://e.test) \`code\` ${'long '.repeat(100)}`
    const text = handReportMarkdown({ title: 'Synth', runId: RUN, when: '2026-11-19', results: [result('TC2002', { notes })] })
    const cellText = text.split('\n').find((l) => l.startsWith('| A |')).split(' | ')[4]
    expect(cellText).not.toMatch(/[<>[\]()!`]/)
    expect(cellText.length).toBeLessThanOrEqual(302)
  })

  it('notes a check dispatched with an unresolved input (owner decision B)', () => {
    const text = handReportMarkdown({ title: 'Synth', runId: RUN, when: '2026-11-19', results: [result('TC2002', { unresolved: ['openUrl', 'step 2'], verdict: 'INCONCLUSIVE (unresolved openUrl)', notes: 'Could not reach it.' })] })
    const row = text.split('\n').find((l) => l.startsWith('| A |'))
    expect(row).toBe('| A | TC2002 | INCONCLUSIVE (unresolved openUrl) | — | Could not reach it. Dispatched with unresolved openUrl, step 2. hand-check gap: openUrl. |')
    expect(tcVerdicts(text)).toEqual([['TC2002', 'INCONCLUSIVE (unresolved openUrl)']])
  })

  it('names a tool gap and a re-dispatch in the notes (SPEC-hand-check F1), one verdict row per check', () => {
    const results = [
      result('TC2002', { verdict: 'INCONCLUSIVE (unresolved openUrl)', notes: '' }),
      result('TC3003', { notes: 'Passed.', retryOf: 'hand:s_TC3003', firstVerdict: 'INCONCLUSIVE (invalid output: missing evidence)' }),
    ]
    const text = handReportMarkdown({ title: 'Synth', runId: RUN, when: '2026-11-19', results })
    const rows = text.split('\n').filter((l) => /^\| [AB] \|/.test(l))
    expect(rows[0]).toBe('| A | TC2002 | INCONCLUSIVE (unresolved openUrl) | — | hand-check gap: openUrl. |')
    expect(rows[1]).toBe('| B | TC3003 | PASS | — | Passed. Second dispatch: the first ended INCONCLUSIVE invalid output: missing evidence. |')
    expect(tcVerdicts(text)).toEqual([['TC2002', 'INCONCLUSIVE (unresolved openUrl)'], ['TC3003', 'PASS']])
  })

  // #1263 owner decision A: the cleared calls hand did not check, after the table, each with its reason.
  it('lists the cleared calls after the table; the table stays as it was', () => {
    const OLD = 'synth:2026-11-15'
    const cleared = [
      { caseId: id('TC7007', OLD), tcId: 'TC7007', passRun: 'synth:2026-11-17', attribution: 'both', reason: 'cleared by CI pass (synth:2026-11-17, both)' },
      { caseId: id('TC8008', OLD), tcId: 'TC8008', passRun: 'synth:2026-11-17', attribution: null, reason: 'cleared by CI pass (synth:2026-11-17, unknown)' },
    ]
    const text = handReportMarkdown({ title: 'Synth', runId: RUN, when: '2026-11-19', results: RESULTS, cleared })
    expect(text.startsWith(md().trimEnd())).toBe(true)
    expect(handReportRows(text)).toEqual(handReportRows(md()))
    expect(text.trimEnd().split('\n').slice(-4)).toEqual([
      '**Not checked (a CI pass cleared the call):**',
      '',
      `- TC7007 (${id('TC7007', OLD)}): cleared by CI pass (synth:2026-11-17, both)`,
      `- TC8008 (${id('TC8008', OLD)}): cleared by CI pass (synth:2026-11-17, unknown)`,
    ])
    expect(handReportMarkdown({ title: 'Synth', runId: RUN, when: '2026-11-19', results: RESULTS, cleared: [] })).toBe(md())
  })

  // Batches, not a cap (2026-11-22): every runnable check is done, so the report has no deferral line.
  it('lists no deferral', () => {
    expect(md()).not.toContain('Deferred')
  })
})

describe('HAND-REPORT read back from the markdown', () => {
  it('has the date, one row per hand result, and each TC with its result verdict (siblings inherit)', () => {
    expect(handReportWhen(md())).toBe('2026-11-19')
    const rows = handReportRows(md())
    expect(rows.map((r) => r.letter)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
    expect(rows.map((r) => r.verdict)).toEqual(RESULTS.map((r) => r.verdict))
    expect(tcVerdicts(md())).toEqual([
      ['TC1001_01', 'FAIL PRODUCT'], ['TC1001_02', 'FAIL PRODUCT'], ['TC2002', 'PASS'], ['TC3003', 'FAIL SCRIPT'],
      ['TC4004', 'BLOCKED (unresolved openUrl)'], ['TC5005', 'INCONCLUSIVE (scope violation)'],
      ['TC6006', 'INCONCLUSIVE (invalid output: when: must be YYYY-MM-DD)'], ['BCIN-7_04', 'INCONCLUSIVE (no output)'],
    ])
  })

  it('every row carries at least one TC id and a verdict; deferred checks are not rows', () => {
    const rows = handReportRows(md())
    expect(rows.every((r) => r.ids.length > 0 && r.ids.every((id) => /^(TC\d+|[A-Z]+-\d+)(_\d+)?$/.test(id)))).toBe(true)
    expect(rows.every((r) => r.verdict.length > 0)).toBe(true)
    expect(tcVerdicts(md()).some(([tc]) => tc === 'TC7007')).toBe(false)
  })
})
