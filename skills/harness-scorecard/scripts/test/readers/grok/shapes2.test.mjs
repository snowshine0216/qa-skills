import { describe, expect, it } from 'vitest'
import { detectShape, parseSummary } from '../../../lib/readers/grok/shapes/index.mjs'

const items = {
  date: '2026-10-27',
  overall: { total: 59, passed: 40, failed: 15, unstable: 0, notAssessed: 4 },
  items: [
    { view: 'CustomAppWebTest', job: 'LibraryWeb_CustomApp_Pipeline', buildNumber: 2445, classification: 'image', testId: 'TC78891' },
    { view: 'LibraryHome', job: 'LibraryHome_FolderLevelSharing', buildNumber: 29, classification: 'script', testId: 'BCDA-10101_3,BCDA-10101_4' },
  ],
  scriptFailures: [{ view: 'LibraryHome', job: 'LibraryHome_FolderLevelSharing', buildNumber: 29, classification: 'script', testId: 'BCDA-10101_3' }],
}
const failuresCls = {
  date: '2026-10-29',
  overall: { total: 59, passed: 48, failed: 10, not_assessed: 1 },
  failures: [
    { view: 'CustomAppWebTest', job: 'LibraryWeb_CustomApp_Multijob', build: 868, test_id: '(MultiJob)', cls: 'infra' },
    { view: 'LibraryHome', job: 'LibraryHome_ListView', build: 12, test_id: 'TC84217_02', cls: 'script' },
  ],
}
const reBuckets = {
  date: '2026-11-02',
  counts: { total: 36, passed: 25, failed: 9, not_assessed: 2 },
  product: [{ class: 'prod', job: 'LibraryWeb_Report_UICheck', build: 715, ids: ['BCIN-9445_01'] }],
  script: [{ class: 'script', job: 'LibraryWeb_Report_DerivedElements', build: 4, id: 'BCIN-9416_04' }],
  image: [{ id: 'BCIN-6511_07', job: 'LibraryWeb_Report_MDXReport', build: 420 }],
  infra: [{ job: 'LibraryWeb_Report_MultiJob', build: 899 }],
  not_assessed: [{ job: 'LibraryWeb_Report_ContextualLinking', reason: 'notbuilt' }],
}
const countsOnlyViews = { date: '2026-11-04', overall: { jobs: 59, passed: 51, failed: 7, not_assessed: 1 }, views: { LibraryHome: { total: 37 } } }
const countsOnlyJobs = { generated_at: '2026-11-09 10:16:06 Asia/Shanghai', overall: 36, passed: 25, failed: 9, failed_jobs: ['A', 'B'], not_assessed_jobs: ['C'] }
const helper = { DerivedElements: { failed_test_cases: 'BCIN-9416_04,BCIN-9416_12', baseUrl: 'x' } }

describe('detectShape, part 2', () => {
  it.each([
    [items, 'items'],
    [failuresCls, 'failures-cls'],
    [reBuckets, 're-buckets'],
    [countsOnlyViews, 'counts-only'],
    [countsOnlyJobs, 'counts-only'],
  ])('%#', (json, expected) => expect(detectShape(json)).toBe(expected))

  it('console-parse helper files are recognised by name and skipped', () => {
    expect(parseSummary(helper, { fileName: 'parse_summary.json' })).toEqual({ ok: true, shape: 'console-parse-helper', skipped: true, date: null, counts: null, entries: [], warnings: [] })
    expect(parseSummary(helper, { fileName: 'parsed-summary.json' })).toMatchObject({ shape: 'console-parse-helper', skipped: true })
  })
})

describe('jenkins-view (pre-2026-10-26 raw Jenkins dumps: counts only, no triage)', () => {
  const ts = (iso) => Date.parse(iso)
  const view = {
    _class: 'hudson.model.ListView',
    jobs: [
      { name: 'ColorThemeDark_WDIO', color: 'red', lastBuild: { result: 'FAILURE', number: 50, timestamp: ts('2026-10-19T02:00:00Z') } },
      { name: 'LibraryHomePage_WDIO', color: 'blue', lastBuild: { result: 'SUCCESS', number: 55, timestamp: ts('2026-10-19T03:00:00Z') } },
      { name: 'X_WDIO', color: 'yellow', lastBuild: { result: 'UNSTABLE', number: 9, timestamp: ts('2026-10-18T23:00:00Z') } },
      { name: 'NeverBuilt', color: 'notbuilt', lastBuild: null },
    ],
  }
  it('detects and counts jobs by last result; view from the file name; date from the newest build (Asia/Shanghai)', () => {
    expect(detectShape(view)).toBe('jenkins-view')
    expect(parseSummary(view, { fileName: 'LibraryHome.json' })).toEqual({
      ok: true, shape: 'jenkins-view', date: '2026-10-19', view: 'LibraryHome',
      counts: { jobs: 4, passed: 1, failed: 2, notAssessed: 1 }, entries: [], warnings: [{ reason: 'COUNTS_ONLY' }],
    })
  })
  it('maps the lowercase dump names to their views', () => {
    expect(parseSummary(view, { fileName: 'customapp.json' }).view).toBe('CustomAppWebTest')
    expect(parseSummary(view, { fileName: 'subscription.json' }).view).toBe('SubscriptionWebTest')
    expect(parseSummary(view, { fileName: 'view.json', folder: 'r1020' }).view).toBe('ReportEditor')
  })
})

describe('parseSummary, part 2', () => {
  const tcs = (out) => out.entries.map((e) => [e.tc, e.triage])

  it('items: expands comma TC lists and de-duplicates entries repeated in scriptFailures', () => {
    expect(tcs(parseSummary(items, {}))).toEqual([['TC78891', 'image'], ['BCDA-10101_3', 'script'], ['BCDA-10101_4', 'script']])
  })

  it('failures-cls: "(MultiJob)" becomes a job-level pseudo id', () => {
    expect(tcs(parseSummary(failuresCls, {}))).toEqual([['JOB:LibraryWeb_CustomApp_Multijob', 'env'], ['TC84217_02', 'script']])
  })

  it('re-buckets: top-level class arrays, the ReportEditor view from the file name, and not-assessed jobs', () => {
    const out = parseSummary(reBuckets, { fileName: 'reporteditor-review-2026-11-02.summary.json' })
    expect(tcs(out)).toEqual([
      ['BCIN-9445_01', 'possible-prod'], ['BCIN-9416_04', 'script'], ['BCIN-6511_07', 'image'],
      ['JOB:LibraryWeb_Report_MultiJob', 'env'], ['JOB:LibraryWeb_Report_ContextualLinking', 'not-assessed'],
    ])
    expect(out.entries.every((e) => e.view === 'ReportEditor')).toBe(true)
  })

  it('counts-only: counts and date, no TC rows, and a COUNTS_ONLY warning so the day is partial', () => {
    expect(parseSummary(countsOnlyViews, {})).toMatchObject({ ok: true, shape: 'counts-only', date: '2026-11-04', counts: { jobs: 59, failed: 7 }, entries: [], warnings: [{ reason: 'COUNTS_ONLY' }] })
    expect(parseSummary(countsOnlyJobs, {})).toMatchObject({ date: '2026-11-09', counts: { jobs: 36, failed: 9 }, entries: [] })
  })
})
