import { describe, expect, it } from 'vitest'
import { assembleRows } from '../../../lib/readers/grok/assemble.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const READ_AT = '2026-11-14T10:00:00Z'
const summary = (date, entries, counts = null, ref = `${date}/summary.json`) =>
  ({ ref, kind: 'summary', hash: `sha256:${ref}`, date, parsed: { ok: true, shape: 'classifications-array', date, counts, entries, warnings: [] } })
const entry = (tc, triage, extra = {}) => ({ view: 'LibraryHome', job: 'JOB_A', build: 1, tc, triage, handTo: null, spec: null, ...extra })
const hand = (date, verdicts, quarantine = [], ref = `${date}/HAND-REPORT.md`) =>
  ({ ref, kind: 'hand-report', hash: `sha256:${ref}`, date, parsed: { date, tables: 1, rows: verdicts.length + quarantine.length, verdicts, quarantine } })
const verdict = (tc, v, extra = {}) => ({ tc, verdict: v, fallbackReason: null, line: 5, jiraKeys: [], ...extra })

const page = (date, entries, family = 'Afternoon', counts = null, ref = `review-html/${family === 'Afternoon' ? 'afternoon' : 'reporteditor'}-review-${date}.html`) =>
  ({ ref, kind: 'review-html', hash: `sha256:${ref}`, date, parsed: { ok: true, date, family, counts, entries, warnings: [] } })
const htmlEntry = (tc, triage, extra = {}) => ({ tc, triage, view: 'LibraryHome', job: 'JOB_A', build: 1, ...extra })

describe('assembleRows — consolidated review HTML', () => {
  it('a day with only the HTML page gets summary-backed rows from it', () => {
    const out = assembleRows([page('2026-11-10', [htmlEntry('TC1', 'possible-prod'), htmlEntry('TC2', 'image', { job: 'JOB_B', build: 7 })])], READ_AT)
    expect(out.rows.map((r) => [r.id, r.facts.triage, r.facts.inSummary, r.facts.build, r.source.kind])).toEqual([
      ['pipeline-tc:2026-11-10:JOB_A:TC1', 'possible-prod', true, 1, 'grok-review-html'],
      ['pipeline-tc:2026-11-10:JOB_B:TC2', 'image', true, 7, 'grok-review-html'],
    ])
    out.rows.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
  })

  it('when both exist, triage stays the first call (JSON); the page class is the final triage; a revision warns', () => {
    const out = assembleRows([
      summary('2026-11-06', [entry('TC1', 'script', { spec: 'a.spec.js' }), entry('TC2', 'image')]),
      page('2026-11-06', [htmlEntry('TC1', 'possible-prod', { job: 'A' }), htmlEntry('TC2', 'image'), htmlEntry('TC3', 'script')]),
    ], READ_AT)
    expect(out.rows.map((r) => [r.id, r.facts.triage, r.facts.finalTriage, r.facts.spec, r.facts.triageFrom])).toEqual([
      ['pipeline-tc:2026-11-06:JOB_A:TC1', 'script', 'possible-prod', 'a.spec.js', 'summary-json'],
      ['pipeline-tc:2026-11-06:JOB_A:TC2', 'image', 'image', null, 'summary-json'],
      ['pipeline-tc:2026-11-06:JOB_A:TC3', 'script', 'script', null, 'review-html'],
    ])
    expect(out.warnings).toContainEqual({ ref: 'review-html/afternoon-review-2026-11-06.html', reason: 'TRIAGE_REVISED_ON_PAGE', detail: 'TC1', expected: 'script', actual: 'possible-prod' })
  })

  it('JSON rows the HTML page does not list are kept; their final triage is the JSON class', () => {
    const out = assembleRows([summary('2026-11-06', [entry('TC1', 'script')]), page('2026-11-06', [htmlEntry('TC2', 'image')])], READ_AT)
    expect(out.rows.map((r) => [r.facts.tc, r.facts.triage, r.facts.finalTriage, r.facts.triageFrom])).toEqual([['TC1', 'script', 'script', 'summary-json'], ['TC2', 'image', 'image', 'review-html']])
  })

  it('a hand verdict joins the HTML-backed row instead of creating a triage-unknown row', () => {
    const out = assembleRows([page('2026-11-10', [htmlEntry('TC9', 'script')]), hand('2026-11-10', [verdict('TC9', 'fallback', { fallbackReason: 'credentials' })])], READ_AT)
    expect(out.rows.map((r) => [r.id, r.facts.triage, r.facts.hand, r.facts.inSummary])).toEqual([['pipeline-tc:2026-11-10:JOB_A:TC9', 'script', 'fallback', true]])
  })

  it('HTML day counts replace JSON and Jenkins-view counts of the same date and family', () => {
    const counts = { jobs: 59, passed: 41, failed: 15, notAssessed: 3 }
    const out = assembleRows([
      summary('2026-11-10', [], { jobs: 59, passed: 40, failed: 16, notAssessed: 3 }, '20261110-afternoon/afternoon-review-2026-11-10-summary.json'),
      page('2026-11-10', [htmlEntry('TC1', 'script')], 'Afternoon', counts),
      summary('2026-11-10', [], { jobs: 36, passed: 22, failed: 12, notAssessed: 2 }, '20261110-reporteditor/reporteditor-review-2026-11-10-summary.json'),
    ], READ_AT)
    expect(out.dayCounts.map((d) => [d.date, d.group, d.failed, d.ref])).toEqual([
      ['2026-11-10', 'Afternoon', 15, 'review-html/afternoon-review-2026-11-10.html'],
      ['2026-11-10', 'ReportEditor', 12, '20261110-reporteditor/reporteditor-review-2026-11-10-summary.json'],
    ])
  })

  it('a page without a classification table is quarantined', () => {
    const file = { ref: 'review-html/afternoon-review-2026-10-01.html', kind: 'review-html', hash: 'sha256:x', date: '2026-10-01', parsed: { ok: false, reason: 'NO_CLASSIFICATION_TABLE' } }
    expect(assembleRows([file], READ_AT).quarantine).toEqual([{ ref: file.ref, reason: 'NO_CLASSIFICATION_TABLE', detail: null }])
  })
})

describe('assembleRows', () => {
  it('turns summary entries into valid pipeline-tc rows', () => {
    const out = assembleRows([summary('2026-11-06', [entry('TC1', 'script'), entry('TC2', 'possible-prod', { handTo: 'Test' })])], READ_AT)
    const tcs = out.rows.filter((r) => r.lane === 'pipeline-tc')
    expect(tcs.map((r) => [r.id, r.facts.triage, r.facts.hand])).toEqual([
      ['pipeline-tc:2026-11-06:JOB_A:TC1', 'script', null],
      ['pipeline-tc:2026-11-06:JOB_A:TC2', 'possible-prod', null],
    ])
    tcs.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
  })

  it('attaches a hand verdict to the same TC on the same day, else the nearest earlier triage within 3 days', () => {
    const out = assembleRows([
      summary('2026-11-05', [entry('TC1', 'possible-prod')]),
      summary('2026-11-06', [entry('TC1', 'possible-prod')]),
      hand('2026-11-06', [verdict('TC1', 'product', { jiraKeys: ['BCIN-10526'] })]),
      hand('2026-11-09', [verdict('TC1', 'hand-pass')]),
    ], READ_AT)
    const byId = Object.fromEntries(out.rows.map((r) => [r.id, r]))
    expect(byId['pipeline-tc:2026-11-06:JOB_A:TC1'].facts).toMatchObject({ hand: 'hand-pass', jiraKeys: ['BCIN-10526'] })
    expect(byId['pipeline-tc:2026-11-05:JOB_A:TC1'].facts.hand).toBeNull()
  })

  it('keeps the hand report day of the verdict that set hand (handAt, for turnaround)', () => {
    const out = assembleRows([
      summary('2026-11-05', [entry('TC1', 'possible-prod'), entry('TC2', 'possible-prod')]),
      hand('2026-11-06', [verdict('TC1', 'product')]),
      hand('2026-11-07', [verdict('TC1', 'hand-pass')]),
    ], READ_AT)
    const byId = Object.fromEntries(out.rows.map((r) => [r.id, r]))
    expect(byId['pipeline-tc:2026-11-05:JOB_A:TC1'].facts).toMatchObject({ hand: 'hand-pass', handAt: '2026-11-07' })
    expect(byId['pipeline-tc:2026-11-05:JOB_A:TC2'].facts.handAt).toBeUndefined()
  })

  it('a known-issue verdict sets no handAt', () => {
    const out = assembleRows([summary('2026-11-06', [entry('TC1', 'possible-prod')]), hand('2026-11-06', [verdict('TC1', 'known')])], READ_AT)
    expect(out.rows[0].facts.handAt).toBeUndefined()
  })

  it('a hand verdict with no triage row within 3 days creates a row with triage "unknown"', () => {
    const out = assembleRows([hand('2026-11-10', [verdict('TC9', 'fallback', { fallbackReason: 'credentials' })])], READ_AT)
    expect(out.rows).toEqual([expect.objectContaining({ id: 'pipeline-tc:2026-11-10:unknown-job:TC9', facts: expect.objectContaining({ triage: 'unknown', hand: 'fallback', fallbackReason: 'credentials' }) })])
    expect(validateRow(out.rows[0]).ok).toBe(true)
  })

  it('a known-issue hand verdict marks the triage row known instead of setting a hand verdict', () => {
    const out = assembleRows([summary('2026-11-06', [entry('TC1', 'possible-prod')]), hand('2026-11-06', [verdict('TC1', 'known')])], READ_AT)
    expect(out.rows[0].facts).toMatchObject({ hand: null, known: true })
  })

  it('builds one fix row per TC from Fix Bot evidence, with the furthest step reached', () => {
    const out = assembleRows([
      summary('2026-10-29', [entry('TC1', 'script', { handTo: 'Fix' }), entry('TC2', 'script')]),
      { ref: '20261030-reporteditor/handoff.md', kind: 'handoff', hash: 'sha256:h', date: '2026-10-30', parsed: { items: [{ tc: 'TC1', status: 'implemented', localReruns: '3/3', step: 'local-green', bounced: false, line: 4 }], quarantine: [] } },
      { ref: 'x/PUSH_SUMMARY.md', kind: 'push', hash: 'sha256:p', date: '2026-10-31', parsed: { pr: 25290, branch: 'fix/QAC-569-x', date: '2026-10-31', tcs: ['TC1'] } },
      { ref: 'y/IMPLEMENT_SUMMARY.md', kind: 'implement', hash: 'sha256:i', date: '2026-10-30', parsed: { job: 'JOB_A', date: '2026-10-30', branch: 'b', approved: true, safetyFlags: ['wait_or_sleep_added'], localReruns: '3/3', pushed: false, tcs: ['TC1'] } },
    ], READ_AT)
    const fixes = out.rows.filter((r) => r.lane === 'fix')
    expect(fixes).toHaveLength(1)
    expect(fixes[0]).toMatchObject({ id: 'fix:grok:TC1:2026-10-29', date: '2026-10-29', facts: { origin: 'grok', tc: 'TC1', step: 'pr', pr: 25290, localReruns: '3/3', approved: true, bounced: false, outcome: 'open', risky: [{ flag: 'wait_or_sleep_added', approved: null }] } })
    expect(validateRow(fixes[0]).ok).toBe(true)
  })

  it('collects quarantine with refs, and day counts for automation health', () => {
    const out = assembleRows([
      summary('2026-11-06', [entry('TC1', 'script')], { jobs: 59, passed: 49, failed: 9, notAssessed: 1 }),
      hand('2026-11-06', [], [{ line: 7, reason: 'AMBIGUOUS_FAIL', tc: 'TC5', text: 'FAIL' }]),
      { ref: 'z/broken-summary.json', kind: 'summary', hash: 'sha256:z', date: null, parsed: { ok: false, reason: 'UNKNOWN_SUMMARY_SHAPE' } },
    ], READ_AT)
    expect(out.quarantine).toEqual([
      { ref: '2026-11-06/HAND-REPORT.md#L7', reason: 'AMBIGUOUS_FAIL', detail: 'TC5' },
      { ref: 'z/broken-summary.json', reason: 'UNKNOWN_SUMMARY_SHAPE', detail: null },
    ])
    expect(out.dayCounts).toEqual([{ date: '2026-11-06', group: 'Afternoon', view: 'LibraryHome', jobs: 59, passed: 49, failed: 9, notAssessed: 1, ref: '2026-11-06/summary.json' }])
  })

  it('warns when distinct failed jobs in the entries differ from the summary failed count', () => {
    const out = assembleRows([summary('2026-11-06', [entry('TC1', 'script'), entry('TC2', 'image', { job: 'JOB_B' })], { jobs: 10, passed: 7, failed: 3, notAssessed: 0 })], READ_AT)
    expect(out.warnings).toEqual([{ ref: '2026-11-06/summary.json', reason: 'DISTINCT_FAILED_JOBS_MISMATCH', expected: 3, actual: 2 }])
  })

  it('CR-M5 evidence more than 14 days apart forms separate fix episodes; bounce proof keeps its date', () => {
    const handoff = (date, items) => ({ ref: `${date}/handoff.md`, kind: 'handoff', hash: `sha256:${date}`, date, parsed: { items, quarantine: [] } })
    const out = assembleRows([
      handoff('2026-10-01', [{ tc: 'TC1', status: 'implemented', localReruns: '3/3', step: 'local-green', bounced: false, line: 1 }]),
      handoff('2026-10-05', [{ tc: 'TC1', status: 'implemented', localReruns: '3/3', step: 'local-green', bounced: false, line: 1 }]),
      handoff('2026-11-01', [{ tc: 'TC1', status: 'product', localReruns: null, step: null, bounced: true, line: 1 }]),
    ], READ_AT)
    const fixes = out.rows.filter((r) => r.lane === 'fix')
    expect(fixes.map((f) => [f.id, f.facts.step, f.facts.bounced, f.facts.bouncedAt])).toEqual([
      ['fix:grok:TC1:2026-10-01', 'local-green', false, null],
      ['fix:grok:TC1:2026-11-01', 'handed', true, '2026-11-01'],
    ])
  })

  it('CR-M1 summary rows are inSummary; hand-only rows are not', () => {
    const out = assembleRows([summary('2026-11-06', [entry('TC1', 'script')]), hand('2026-11-06', [verdict('TC9', 'product')])], READ_AT)
    const byTc = Object.fromEntries(out.rows.map((r) => [r.facts.tc, r.facts.inSummary]))
    expect(byTc).toEqual({ TC1: true, TC9: false })
  })

  it('CR-M3 a hand report without a verdict table, an undated fix artifact and a fix artifact without TC ids are quarantined', () => {
    const out = assembleRows([
      { ref: 'a/HAND-REPORT.md', kind: 'hand-report', hash: 'sha256:a', date: '2026-11-06', parsed: { date: null, tables: 0, rows: 0, verdicts: [], quarantine: [] } },
      { ref: 'b/IMPLEMENT_SUMMARY.md', kind: 'implement', hash: 'sha256:b', date: null, parsed: { job: 'J', date: null, branch: null, approved: null, safetyFlags: [], localReruns: null, pushed: null, tcs: ['TC1'] } },
      { ref: 'c/PUSH_SUMMARY.md', kind: 'push', hash: 'sha256:c', date: '2026-11-06', parsed: { pr: 1, branch: null, date: '2026-11-06', tcs: [] } },
    ], READ_AT)
    expect(out.quarantine).toEqual([
      { ref: 'a/HAND-REPORT.md', reason: 'NO_VERDICT_TABLE', detail: null },
      { ref: 'b/IMPLEMENT_SUMMARY.md', reason: 'UNDATED', detail: null },
      { ref: 'c/PUSH_SUMMARY.md', reason: 'NO_TC_ID', detail: null },
    ])
  })

  it('a "HAND" file with no verdict words at all (a plan halt, an addendum) is a listed note, not a quarantine', () => {
    const out = assembleRows([
      { ref: 'a/HAND-REPORT.md', kind: 'hand-report', hash: 'sha256:a', date: '2026-11-05', parsed: { date: null, tables: 0, sections: 0, verdictWords: false, rows: 0, verdicts: [], quarantine: [] } },
    ], READ_AT)
    expect(out.quarantine).toEqual([])
    expect(out.warnings).toContainEqual({ ref: 'a/HAND-REPORT.md', reason: 'NO_HAND_VERDICTS' })
  })

  it('CR-m conflicting duplicate summary rows keep the first and warn', () => {
    const out = assembleRows([
      summary('2026-11-06', [entry('TC1', 'script')], null, 'a/summary.json'),
      summary('2026-11-06', [entry('TC1', 'possible-prod')], null, 'b/summary.json'),
    ], READ_AT)
    expect(out.rows.filter((r) => r.lane === 'pipeline-tc')).toHaveLength(1)
    expect(out.warnings).toContainEqual({ ref: 'b/summary.json', reason: 'DUPLICATE_TC_CONFLICT', expected: 'script', actual: 'possible-prod' })
  })

  it('an undated file is quarantined, not given a guessed date', () => {
    const out = assembleRows([summary(null, [entry('TC1', 'script')])], READ_AT)
    expect(out.rows).toEqual([])
    expect(out.quarantine).toEqual([{ ref: 'null/summary.json', reason: 'UNDATED', detail: null }])
  })
})
