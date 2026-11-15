import { describe, expect, it } from 'vitest'
import { parseHandReport } from '../../../lib/readers/grok/handReport.mjs'

// Four real table layouts (2026-11-14 survey), trimmed. No credentials.
const report = `# HAND-REPORT — Afternoon review 2026-11-10

**When:** 2026-11-10, about 14:13–14:45 Asia/Shanghai

| Case | IDs | Verdict | Notes |
|---|---|---|---|
| A / c0 | TC70781_08 | **FAIL PRODUCT** (link-drill blocked) | Electronics click throws a product TypeError |
| B / c1 | TC96197_04, TC96197_08 | **BLOCKED** (credentials) | No sanctioned \`web_memory\` password |
| D / c3 | TC99187_04 / _05 | **INCONCLUSIVE** (partial SCRIPT on Edit click only) | Not a four-case PASS |

| Field | Value |
|---|---|
| Library | 11.6.1200.00487 |

| Case | Ticket | Result | Classification (product/script/env) | User used | What you saw (1–3 lines) |
|---|---|---|---|---|---|
| A | TC82383 | **PASS** | **SCRIPT** (CI "not clickable" = overlay + hydrate timing; product OK) | web.customapp | ok |
| E | TC81200_1 | **FAIL** |  | tqmsuser | SQL View shows no Tables Accessed. Flag possible oracle. |

| Case | Hand | Class | User | Host | What you saw |
|---|---|---|---|---|---|
| BCIN-9416_12 | SKIP | known **FAIL PRODUCT** | — | pq2sm | Yesterday: DE still on grid header |
| BCIN-6468_01 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | button absent |

| Case | Result | Runs | Regression vs script/env | Notes |
|---|---|---|---|---|
| **TC95516_02** | **PASS** | 3/3 | **script/env** (not CI-user product regression) | tooltips present |
| Case 9 | **PASS** | 1/1 | script | no TC id in this row |
`

describe('parseHandReport', () => {
  const out = parseHandReport(report)

  it('reads every verdict table and skips non-verdict tables', () => {
    expect(out.tables).toBe(4)
  })

  it('normalizes each TC verdict, expanding multi-TC cells, with the fallback reason', () => {
    expect(out.verdicts.map((v) => [v.tc, v.verdict, v.fallbackReason])).toEqual([
      ['TC70781_08', 'product', null],
      ['TC96197_04', 'fallback', 'credentials'],
      ['TC96197_08', 'fallback', 'credentials'],
      ['TC99187_04', 'fallback', 'inconclusive'],
      ['TC99187_05', 'fallback', 'inconclusive'],
      ['TC82383', 'hand-pass', null],
      ['BCIN-9416_12', 'known', null],
      ['BCIN-6468_01', 'product', null],
      ['TC95516_02', 'hand-pass', null],
    ])
  })

  it('quarantines ambiguous verdicts and rows without a TC id, with their line numbers', () => {
    expect(out.quarantine).toEqual([
      expect.objectContaining({ reason: 'AMBIGUOUS_FAIL', tc: 'TC81200_1' }),
      expect.objectContaining({ reason: 'NO_TC_ID' }),
    ])
    out.quarantine.forEach((q) => expect(q.line).toBeGreaterThan(0))
  })

  it('reads the report date from the **When:** line', () => {
    expect(out.date).toBe('2026-11-10')
  })

  it('every data row of a verdict table is either a verdict or quarantined (property)', () => {
    const verdictRows = new Set(out.verdicts.map((v) => v.line))
    expect(verdictRows.size + out.quarantine.length).toBe(out.rows)
  })

  it('finds the TC id in a "Spec / TC" column (real 2026-10-29 layout)', () => {
    const text = '| Case | Spec / TC | Hand | Class | Theme |\n|------|------|------|------|------|\n| **A** | DerivedElementsEligibility BCIN-9416_12 (Category) | **FAIL** | **PRODUCT** | DE visible |\n'
    expect(parseHandReport(text).verdicts).toEqual([{ tc: 'BCIN-9416_12', verdict: 'product', fallbackReason: null, line: 3, jiraKeys: [] }])
  })

  it('each verdict carries the Jira keys mentioned in its row (not the TC ticket prefix)', () => {
    const text = '| Case | IDs | Verdict | Notes |\n|---|---|---|---|\n| A | BCIN-6468_01 | **FAIL PRODUCT** | filed BCIN-10526; see BCDA-12032 |\n'
    expect(parseHandReport(text).verdicts[0].jiraKeys).toEqual(['BCDA-12032', 'BCIN-10526'])
  })

  it('a report with no verdict table yields nothing and no error', () => {
    expect(parseHandReport('# notes\n\nno tables here')).toEqual({ date: null, tables: 0, sections: 0, verdictWords: false, rows: 0, verdicts: [], quarantine: [] })
  })

  it('a class-only table ("| TC | Class |") gives verdicts; "out of scope" rows are skipped, not quarantined', () => {
    const text = '# HAND-REPORT — #73 (2026-11-06)\n\n## Classification\n\n| TC | Class |\n|----|-------|\n| TC73977 | real wait (script) |\n| TC23913 | ENV HOLD |\n| TC83617 / 84217_* | out of scope (image) |\n'
    const parsed = parseHandReport(text)
    expect(parsed.verdicts.map(({ tc, verdict }) => ({ tc, verdict }))).toEqual([{ tc: 'TC73977', verdict: 'hand-pass' }, { tc: 'TC23913', verdict: 'fallback' }])
    expect(parsed.quarantine).toEqual([])
    expect(parsed.date).toBe('2026-11-06')
  })

  it('adds section-style verdicts for TCs no table covers, and dates the report from them', () => {
    const parsed = parseHandReport('# Hand-repro report — daily review 2026-11-10\n\n## Case 1 — TC85101 Prompt — **PASS SCRIPT** (2/2)\n')
    expect(parsed).toMatchObject({ date: '2026-11-10', tables: 0, sections: 1, verdictWords: true })
    expect(parsed.verdicts).toEqual([expect.objectContaining({ tc: 'TC85101', verdict: 'hand-pass' })])
  })
})
