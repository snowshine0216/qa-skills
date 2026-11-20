// Snippets are trimmed from the real layouts in ~/Work/qa-runs/review-html (2026-11-14 survey).
import { describe, expect, it } from 'vitest'
import { parseCounts, parseReviewHtml } from '../../../lib/readers/grok/reviewHtml.mjs'

const page = (body) => `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`
const table = (headers, rows) =>
  `<table><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`
const pick = (e) => [e.tc, e.triage, e.view, e.job, e.build]

describe('parseReviewHtml — automation-review layout with the Action column (SPEC-actions F3)', () => {
  const jira = '<a href="https://strategyagile.atlassian.net/browse/BCIN-1234" target="_blank">BCIN-1234</a>'
  const pr = '<a href="https://github.com/mstr-kiai/web-dossier/pull/567" target="_blank">draft PR #567</a>'
  const html = page(`<h2>Summary by classification</h2>
    ${table(['Class', 'Job', 'Test IDs', 'Hand check', 'Action', 'Notes'], [
      ['POSSIBLE PROD', 'LibraryHomePage_WDIO #812', 'TC99187_04', '2026-11-19 FAIL PRODUCT', `ticket: ${jira}`, 'Favoriting fails <a href="#c1">c1</a>'],
      ['DossierAuthoring_WDIO #455', 'TC99187_05, TC99187_06', '', 'TC99187_05: ticket: awaiting approval', 'x <a href="#c2">c2</a>'],
      ['SCRIPT', 'DossierAuthoring_WDIO #455', 'BCIN-152_01', '', `fix: ${pr}`, 'locator <a href="#c3">c3</a>'],
      ['NOT ASSESSED', 'Off_WDIO', '—', '', '', 'disabled'],
    ])}`)
  const out = parseReviewHtml(html, { fileName: 'afternoon-review-2026-11-20.html' })

  it('finds the columns by header: the Action cell (a Jira key, a PR) never reads as a test id', () => {
    expect(out.ok).toBe(true)
    expect(out.warnings).toEqual([])
    expect(out.entries.map((e) => [e.tc, e.triage, e.job, e.build])).toEqual([
      ['TC99187_04', 'possible-prod', 'LibraryHomePage_WDIO', 812],
      ['TC99187_05', 'possible-prod', 'DossierAuthoring_WDIO', 455],
      ['TC99187_06', 'possible-prod', 'DossierAuthoring_WDIO', 455],
      ['BCIN-152_01', 'script', 'DossierAuthoring_WDIO', 455],
      ['JOB:Off_WDIO', 'not-assessed', 'Off_WDIO', null],
    ])
  })
})

describe('parseReviewHtml — standard layout (afternoon 10-26+, reporteditor 10-30+)', () => {
  const html = page(`<h1>Afternoon automation review — 2026-11-10</h1>
    <div>Overall 59 jobs Passed 41 Failed 15 Unstable 0 Not assessed 3</div>
    <h2>Summary by classification</h2>
    ${table(['Class', 'View', 'Job', 'Failure', 'IDs'], [
      ['Possible prod failure', 'LibraryHome', 'DefaultView_WDIO #66', 'doNotDisplay', 'TC70781_08'],
      ['LibraryHome', 'WDIO_ReleaseWrokingSet_All #66', 'back to home', 'TC96197_04, TC96197_08'],
      ['Script failure', 'SubscriptionWebTest', 'Snapshot_Report_And_InfoWindow #1454', 'tooltip', 'TC99187_04, TC99187_05'],
      ['Infra / pipeline', 'CustomAppWebTest', 'LibraryWeb_CustomApp_Multijob #879', 'disabled', '—'],
    ])}
    <h2>LibraryHome</h2>${table(['Job / build', 'DefaultView_WDIO #66'], [['Test ID', 'TC70781_08']])}`)
  const out = parseReviewHtml(html, { fileName: 'afternoon-review-2026-11-10.html' })

  it('reads one entry per TC with the class carried down the rowspan', () => {
    expect(out.ok).toBe(true)
    expect(out.entries.map(pick)).toEqual([
      ['TC70781_08', 'possible-prod', 'LibraryHome', 'DefaultView_WDIO', 66],
      ['TC96197_04', 'possible-prod', 'LibraryHome', 'WDIO_ReleaseWrokingSet_All', 66],
      ['TC96197_08', 'possible-prod', 'LibraryHome', 'WDIO_ReleaseWrokingSet_All', 66],
      ['TC99187_04', 'script', 'SubscriptionWebTest', 'Snapshot_Report_And_InfoWindow', 1454],
      ['TC99187_05', 'script', 'SubscriptionWebTest', 'Snapshot_Report_And_InfoWindow', 1454],
      ['JOB:LibraryWeb_CustomApp_Multijob', 'env', 'CustomAppWebTest', 'LibraryWeb_CustomApp_Multijob', 879],
    ])
  })

  it('takes the date from the file name, the family from the file name and the overall counts', () => {
    expect(out).toMatchObject({ date: '2026-11-10', family: 'Afternoon', counts: { jobs: 59, passed: 41, failed: 15, notAssessed: 3 } })
  })

  it('ignores per-card detail tables', () => {
    expect(out.entries.filter((e) => e.tc === 'TC70781_08')).toHaveLength(1)
  })
})

describe('parseReviewHtml — older layouts', () => {
  it('afternoon 10-15: per-view tables take the view from the section heading', () => {
    const html = page(`<h2>CustomAppWebTest</h2>${table(['Classification', 'Job / build', 'Failure', 'Test ID'], [
      ['Image baseline needs update', 'LibraryWeb_CustomPalettes_Pipeline #2378', 'palette', 'TC81474_2, TC81474_3'],
      ['Possible prod failure', 'LibraryWeb_CustomApp_PinPanel_Pipeline #2068', 'pinned', 'TC90863_*, TC90865_05'],
    ])}`)
    const out = parseReviewHtml(html, { fileName: 'afternoon-review-2026-10-15.html' })
    expect(out.entries.map(pick)).toEqual([
      ['TC81474_2', 'image', 'CustomAppWebTest', 'LibraryWeb_CustomPalettes_Pipeline', 2378],
      ['TC81474_3', 'image', 'CustomAppWebTest', 'LibraryWeb_CustomPalettes_Pipeline', 2378],
      ['TC90863_*', 'possible-prod', 'CustomAppWebTest', 'LibraryWeb_CustomApp_PinPanel_Pipeline', 2068],
      ['TC90865_05', 'possible-prod', 'CustomAppWebTest', 'LibraryWeb_CustomApp_PinPanel_Pipeline', 2068],
    ])
    expect(out.warnings).toEqual([{ reason: 'WILDCARD_TC_ID', value: 'TC90863_*' }])
  })

  it('afternoon 10-29: lowercase classes, a Test column and a couldBeProduct column', () => {
    const html = page(table(['Class', 'Test', 'Job / build', 'Error', 'couldBeProduct'], [
      ['product', 'TC95498', 'WDIO_TimeoutNotification #57', 'waitUntil', 'yes'],
      ['script', 'BCDA-10101_3', 'LibraryHome_FolderLevelSharing #29', 'username', 'no'],
    ]))
    const out = parseReviewHtml(html, { fileName: 'afternoon-review-2026-10-29.html' })
    expect(out.entries.map(pick)).toEqual([
      ['TC95498', 'possible-prod', null, 'WDIO_TimeoutNotification', 57],
      ['BCDA-10101_3', 'script', null, 'LibraryHome_FolderLevelSharing', 29],
    ])
  })

  it('reporteditor 10-26: "N item(s)" suffixes and a Known class', () => {
    const html = page(table(['Class', 'Job', 'IDs', 'Summary'], [
      ['Possible prod failure4 item(s)', 'Sort #1132', 'TC85322', 'totals'],
      ['UICheck #708', 'BCIN-9445_01', 'Unable to load'],
      ['Known issue (not for Test Bot)1 item(s)', 'UndoRedo #1213', 'TC97485_18', 'padding'],
    ]))
    const out = parseReviewHtml(html, { fileName: 'reporteditor-review-2026-10-26.html' })
    expect(out.family).toBe('ReportEditor')
    expect(out.entries.map((e) => [e.tc, e.triage, e.job])).toEqual([
      ['TC85322', 'possible-prod', 'Sort'], ['BCIN-9445_01', 'possible-prod', 'UICheck'], ['TC97485_18', 'known', 'UndoRedo'],
    ])
  })

  it('reporteditor 10-28: a Class | Cases table with no job column', () => {
    const html = page(table(['Class', 'Cases'], [
      ['image', 'BCIN-6530_04/05/06, TC85613_1'],
      ['prod', 'BCIN-6530_03 MDX ctx menu (BCIN-10483)'],
      ['infra', 'MultiJob #897 Formatting trigger'],
    ]))
    const out = parseReviewHtml(html, { fileName: 'reporteditor-review-2026-10-28.html' })
    expect(out.entries.map((e) => [e.tc, e.triage, e.job])).toEqual([
      ['BCIN-6530_04', 'image', null], ['BCIN-6530_05', 'image', null], ['BCIN-6530_06', 'image', null], ['TC85613_1', 'image', null],
      ['BCIN-6530_03', 'possible-prod', null],
    ])
  })

  it('afternoon 10-28: a Failure index whose Class column is not first', () => {
    const html = page(`<h2>Failure index</h2>${table(['View', 'Job / build', 'Test ID', 'Class', 'Finding'], [
      ['CustomAppWebTest', 'LibraryWeb_CustomApp_Multijob #867', 'Pipeline', 'infra', 'trigger'],
      ['SubscriptionWebTest', 'Snapshot_Report_And_InfoWindow #1441', 'TC99187_06', 'prod', 'Subscribe button'],
    ])}<h2>CustomAppWebTest</h2>${table(['Job / build', 'Test ID', 'Class', 'Finding'], [['LibraryWeb_CustomApp_Multijob #867', 'Pipeline', 'infra', 'trigger']])}`)
    const out = parseReviewHtml(html, { fileName: 'afternoon-review-2026-10-28.html' })
    expect(out.entries.map(pick)).toEqual([
      ['JOB:LibraryWeb_CustomApp_Multijob', 'env', 'CustomAppWebTest', 'LibraryWeb_CustomApp_Multijob', 867],
      ['TC99187_06', 'possible-prod', 'SubscriptionWebTest', 'Snapshot_Report_And_InfoWindow', 1441],
    ])
    expect(out.warnings).toEqual([])
  })

  it('a TC listed twice with different classes keeps the first and warns', () => {
    const html = page(table(['Class', 'Job', 'IDs'], [['script', 'A #1', 'TC1001'], ['image', 'A #1', 'TC1001']]))
    const out = parseReviewHtml(html, { fileName: 'afternoon-review-2026-11-02.html' })
    expect(out.entries.map((e) => [e.tc, e.triage])).toEqual([['TC1001', 'script']])
    expect(out.warnings).toEqual([{ reason: 'DUPLICATE_TC_CONFLICT', value: 'TC1001', expected: 'script', actual: 'image' }])
  })

  it('a Not assessed class becomes not-assessed; an unknown class is a warning, not a guess', () => {
    const html = page(table(['Class', 'Job', 'IDs'], [['Not assessed', 'ShareWithACL', '—'], ['Mystery', 'B #2', 'TC1002']]))
    const out = parseReviewHtml(html, { fileName: 'afternoon-review-2026-11-02.html' })
    expect(out.entries.map((e) => [e.tc, e.triage])).toEqual([['JOB:ShareWithACL', 'not-assessed']])
    expect(out.warnings).toEqual([{ reason: 'UNKNOWN_TRIAGE_CLASS', value: 'Mystery' }])
  })

  it('a page without any classification table is not ok', () => {
    expect(parseReviewHtml(page('<h2>Notes</h2><p>nothing</p>'), { fileName: 'afternoon-review-2026-11-02.html' })).toEqual({ ok: false, reason: 'NO_CLASSIFICATION_TABLE' })
  })
})

describe('parseCounts', () => {
  it.each([
    ['Overall 59 jobs Passed 41 Failed 15 Unstable 0 Not assessed 3', { jobs: 59, passed: 41, failed: 15, notAssessed: 3 }],
    ['Overall: 59 jobs · 40 passed · 15 failed · 0 unstable · 4 not assessed | Cards: 8 image', { jobs: 59, passed: 40, failed: 15, notAssessed: 4 }],
    ['CustomAppWebTest (10 failed / 15) 59jobs 35passed 20failed 0unstable 4not assessed', { jobs: 59, passed: 35, failed: 20, notAssessed: 4 }],
    ['Total jobs: 34 Passed: 19 Failed: 11 Not assessed: 4 (E2E#1351 building)', { jobs: 34, passed: 19, failed: 11, notAssessed: 4 }],
    ['no numbers here', null],
  ])('%s', (text, expected) => {
    expect(parseCounts(text)).toEqual(expected)
  })
})
