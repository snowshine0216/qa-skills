import { describe, expect, it } from 'vitest'
import { detectShape, parseSummary } from '../../../lib/readers/grok/shapes/index.mjs'
import { normalizeTriage, splitJob } from '../../../lib/readers/grok/shapes/common.mjs'

// Minimal hand-built fixtures that mirror the real shapes (2026-11-14 survey). Real files are
// never copied: some contain CI credentials.
const classificationsArray = {
  date: '2026-11-06',
  overall: { jobs: 59, passed: 49, failed: 9, unstable: 0, notAssessed: 1 },
  classifications: [
    { class: 'Possible prod failure', view: 'CustomAppWebTest', job: 'LibraryWeb_CustomApp_CustomizedEmail_Pipeline', buildNumber: 2405, spec: 'specs/a.spec.js', testIds: ['TC86625_02'], handTo: 'Test' },
    { class: 'Script failure', view: 'LibraryHome', job: 'LibraryHome_ListView', buildNumber: 77, testIds: ['TC1001_01', 'TC1001_02'], handTo: 'Fix' },
    { class: 'Possible prod', job: 'LibraryWeb_Report_Sort #1142', ids: ['TC85322'] },
    { class: 'Image', job: 'Snapshots_Blade', build: 772, ids: ['TC99396_1'] },
  ],
}
const bucketsObject = {
  date: '2026-11-02',
  counts: { overall: 59, passed: 48, failed: 10, unstable: 0, not_assessed: 1 },
  classifications: {
    possible_prod_failure: [{ view: 'SubscriptionWebTest', job: 'Snapshot_E2E', build: 1007, ids: ['TC99182_06'] }],
    script_failure: [],
    image_baseline: [{ view: 'LibraryHome', job: 'ColorThemeDark_WDIO', build: 5, ids: ['TC8422_01'] }],
    infra_pipeline: [{ view: 'CustomAppWebTest', job: 'LibraryWeb_CustomApp_Multijob', build: 868, ids: [] }],
  },
}
const scriptProd = {
  date: '2026-10-28',
  scriptFailures: [{ view: 'LibraryHome', job: 'LibraryHome_FolderLevelSharing', buildNumber: 29, testId: 'BCDA-10101_3', classification: 'script' }],
  prodFailures: [{ view: 'SubscriptionWebTest', job: 'Snapshot_Report_And_InfoWindow', buildNumber: 1441, testId: 'TC99187_06', classification: 'prod' }],
  imageFailures: [],
  infraFailures: [{ view: 'CustomAppWebTest', job: 'LibraryWeb_CustomApp_Multijob', buildNumber: 867 }],
}

describe('common helpers', () => {
  it.each([
    ['Possible prod failure', 'possible-prod'], ['Possible prod', 'possible-prod'], ['prod', 'possible-prod'], ['possible_prod_failure', 'possible-prod'],
    ['script', 'script'], ['Script failure', 'script'], ['script_failure', 'script'],
    ['Image', 'image'], ['image_baseline', 'image'], ['Image baseline needs update', 'image'],
    ['infra', 'env'], ['infra_pipeline', 'env'], ['env', 'env'],
    ['known', 'known'], ['banana', null],
  ])('normalizeTriage(%j) → %j', (raw, expected) => expect(normalizeTriage(raw)).toBe(expected))

  it('splitJob separates "Job #123"', () => {
    expect(splitJob('LibraryWeb_Report_Sort #1142')).toEqual({ job: 'LibraryWeb_Report_Sort', build: 1142 })
    expect(splitJob('Snapshot_E2E')).toEqual({ job: 'Snapshot_E2E', build: null })
  })
})

describe('detectShape', () => {
  it.each([
    [classificationsArray, 'classifications-array'],
    [bucketsObject, 'classifications-buckets'],
    [scriptProd, 'script-prod-failures'],
    [{ date: '2026-11-01', weird: true }, null],
    [[], null],
  ])('%#', (json, expected) => expect(detectShape(json)).toBe(expected))
})

describe('parseSummary', () => {
  const ctx = { fileName: 'afternoon-review-2026-11-06-summary.json' }

  it('classifications-array → one entry per TC, with view, job, build, triage and handTo', () => {
    const out = parseSummary(classificationsArray, ctx)
    expect(out).toMatchObject({ ok: true, shape: 'classifications-array', date: '2026-11-06', counts: { jobs: 59, failed: 9, notAssessed: 1 } })
    expect(out.entries).toEqual([
      { view: 'CustomAppWebTest', job: 'LibraryWeb_CustomApp_CustomizedEmail_Pipeline', build: 2405, tc: 'TC86625_02', triage: 'possible-prod', handTo: 'Test', spec: 'specs/a.spec.js' },
      { view: 'LibraryHome', job: 'LibraryHome_ListView', build: 77, tc: 'TC1001_01', triage: 'script', handTo: 'Fix', spec: null },
      { view: 'LibraryHome', job: 'LibraryHome_ListView', build: 77, tc: 'TC1001_02', triage: 'script', handTo: 'Fix', spec: null },
      { view: null, job: 'LibraryWeb_Report_Sort', build: 1142, tc: 'TC85322', triage: 'possible-prod', handTo: null, spec: null },
      { view: null, job: 'Snapshots_Blade', build: 772, tc: 'TC99396_1', triage: 'image', handTo: null, spec: null },
    ])
  })

  it('classifications-buckets → bucket name is the triage; a job-level entry gets a JOB: pseudo id', () => {
    const out = parseSummary(bucketsObject, ctx)
    expect(out.entries.map((e) => [e.tc, e.triage])).toEqual([['TC99182_06', 'possible-prod'], ['TC8422_01', 'image'], ['JOB:LibraryWeb_CustomApp_Multijob', 'env']])
    expect(out.counts).toMatchObject({ jobs: 59, failed: 10, notAssessed: 1 })
  })

  it('script-prod-failures → reads every *Failures bucket', () => {
    const out = parseSummary(scriptProd, ctx)
    expect(out.entries.map((e) => [e.tc, e.triage, e.build])).toEqual([
      ['BCDA-10101_3', 'script', 29], ['TC99187_06', 'possible-prod', 1441], ['JOB:LibraryWeb_CustomApp_Multijob', 'env', 867],
    ])
  })

  it('an unknown shape is not guessed', () => {
    expect(parseSummary({ date: '2026-11-01', weird: true }, ctx)).toEqual({ ok: false, reason: 'UNKNOWN_SUMMARY_SHAPE' })
  })

  it('an entry with an unknown class is reported, not dropped', () => {
    const out = parseSummary({ date: '2026-11-06', classifications: [{ class: 'banana', job: 'J', ids: ['TC1234'] }] }, ctx)
    expect(out.entries).toEqual([])
    expect(out.warnings).toEqual([{ reason: 'UNKNOWN_TRIAGE_CLASS', value: 'banana', job: 'J' }])
  })
})
