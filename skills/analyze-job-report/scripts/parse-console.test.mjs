import { describe, it, expect } from 'vitest'
import { parseConsoleSummary } from './parse-console.mjs'

describe('parseConsoleSummary', () => {
  it('returns empty array when both sections absent', () => {
    expect(parseConsoleSummary('')).toEqual([])
    expect(parseConsoleSummary('some unrelated log content\nno sections here')).toEqual([])
  })

  it('returns empty array when log has other content but sections absent', () => {
    const log = `
Build started
Running tests...
All passed
Build finished
`
    expect(parseConsoleSummary(log)).toEqual([])
  })

  it('parses normal case with 2 TCs having run_3 error messages', () => {
    const log = `
====== Failed Summary ======
- Report_undoredo.spec.js (2 failed)
  - TC97485_21
  - TC97485_17
Failed test cases: TC97485_21, TC97485_17

====== Failed Detail ======
[TC97485_21]
- ✓ run_1
- ✓ run_2
- ✗ run_3
  - Failed: Assertion failed - expected 'Year' but got 'Month'
    at Context.<anonymous> (specs/Report_undoredo.spec.js:120:14)

[TC97485_17]
- ✓ run_1
- ✗ run_2
- ✗ run_3
  - Failed: unexpected report state after new report creation
    at Context.<anonymous> (specs/Report_undoredo.spec.js:200:14)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(2)
    expect(result[0]).toEqual({
      tcId: 'TC97485_21',
      specFile: 'Report_undoredo.spec.js',
      errorMsg: "Assertion failed - expected 'Year' but got 'Month'",
    })
    expect(result[1]).toEqual({
      tcId: 'TC97485_17',
      specFile: 'Report_undoredo.spec.js',
      errorMsg: 'unexpected report state after new report creation',
    })
  })

  it('falls back to last available run_N when TC has no run_3', () => {
    const log = `
====== Failed Summary ======
- MySpec.spec.js (1 failed)
  - TC100_01
Failed test cases: TC100_01

====== Failed Detail ======
[TC100_01]
- ✓ run_1
- ✗ run_2
  - Failed: error on run 2 only
    at Context.<anonymous> (specs/MySpec.spec.js:50:10)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].tcId).toBe('TC100_01')
    expect(result[0].errorMsg).toBe('error on run 2 only')
  })

  it('takes LAST occurrence when "Failed Summary" appears twice', () => {
    const log = `
====== Failed Summary ======
- OldSpec.spec.js (1 failed)
  - TC_OLD_01
Failed test cases: TC_OLD_01

====== Failed Detail ======
[TC_OLD_01]
- ✗ run_1
  - Failed: old error
    at Context.<anonymous> (specs/OldSpec.spec.js:10:5)

====== Failed Summary ======
- NewSpec.spec.js (1 failed)
  - TC_NEW_01
Failed test cases: TC_NEW_01

====== Failed Detail ======
[TC_NEW_01]
- ✗ run_1
  - Failed: new error
    at Context.<anonymous> (specs/NewSpec.spec.js:20:5)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].tcId).toBe('TC_NEW_01')
    expect(result[0].specFile).toBe('NewSpec.spec.js')
    expect(result[0].errorMsg).toBe('new error')
  })

  it('extracts Spectre URL from TC block including fragment', () => {
    const log = `
====== Failed Summary ======
- Report_undoredo.spec.js (1 failed)
  - TC97485_17
Failed test cases: TC97485_17

====== Failed Detail ======
[TC97485_17]
- ✓ run_1
- ✗ run_2
- ✗ run_3
  - Failed: unexpected report state after new report creation
  - Spectre: http://10.23.33.4:3000/projects/wdio_ci/suites/123/runs/456#test_6382357
    at Context.<anonymous> (specs/Report_undoredo.spec.js:200:14)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    // Fragment preserved so fetchSpectreImages can select the correct test entry
    expect(result[0].spectreUrl).toBe('http://10.23.33.4:3000/projects/wdio_ci/suites/123/runs/456#test_6382357')
  })

  it('preserves URL fragment in Spectre URL for correct test selection', () => {
    const log = `
====== Failed Summary ======
- Foo.spec.js (1 failed)
  - TC555_01
Failed test cases: TC555_01

====== Failed Detail ======
[TC555_01]
- ✗ run_1
  - Failed: some failure
  - Spectre: http://spectre.internal/projects/proj/suites/10/runs/99#test_12345
    at Context.<anonymous> (specs/Foo.spec.js:5:3)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].spectreUrl).toBe('http://spectre.internal/projects/proj/suites/10/runs/99#test_12345')
    expect(result[0].spectreUrl).toContain('#test_12345')
  })

  it('parses TC IDs using hyphen separator (TC-ID format)', () => {
    const log = `
====== Failed Summary ======
- Dash.spec.js (1 failed)
  - TC97485-21
Failed test cases: TC97485-21

====== Failed Detail ======
[TC97485-21]
- ✓ run_1
- ✗ run_2
  - Failed: hyphenated TC ID failure
    at Context.<anonymous> (specs/Dash.spec.js:10:5)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].tcId).toBe('TC97485-21')
    expect(result[0].errorMsg).toBe('hyphenated TC ID failure')
  })

  it('does not cut block early when error text contains "[TC" substring', () => {
    const log = `
====== Failed Summary ======
- Ref.spec.js (2 failed)
  - TC111_01
  - TC222_01
Failed test cases: TC111_01, TC222_01

====== Failed Detail ======
[TC111_01]
- ✗ run_1
  - Failed: expected [TC element] to be visible
    at Context.<anonymous> (specs/Ref.spec.js:5:3)

[TC222_01]
- ✗ run_1
  - Failed: different error
    at Context.<anonymous> (specs/Ref.spec.js:10:3)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(2)
    const tc111 = result.find(r => r.tcId === 'TC111_01')
    expect(tc111.errorMsg).toBe('expected [TC element] to be visible')
  })

  it('includes TC with empty errorMsg when TC is in Summary but not in Detail', () => {
    const log = `
====== Failed Summary ======
- Ghost.spec.js (2 failed)
  - TC_GHOST_01
  - TC_DETAIL_02
Failed test cases: TC_GHOST_01, TC_DETAIL_02

====== Failed Detail ======
[TC_DETAIL_02]
- ✗ run_1
  - Failed: detail error
    at Context.<anonymous> (specs/Ghost.spec.js:10:5)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(2)
    const ghost = result.find(r => r.tcId === 'TC_GHOST_01')
    expect(ghost).toBeDefined()
    expect(ghost.errorMsg).toBe('')
    const detailed = result.find(r => r.tcId === 'TC_DETAIL_02')
    expect(detailed.errorMsg).toBe('detail error')
  })

  it('parses BCIN-style IDs (no TC prefix) from summary bullet list', () => {
    const log = `
============================== Failed Summary ==============================
Failed Spec Files:
mdx/ReportEditor_mdxReportFilter.spec.js(2 failed)
- BCIN-6512_01
- BCIN-6512_02

------------------------------ Failed Detail ------------------------------
specs/regression/reportEditor/mdx/ReportEditor_mdxReportFilter.spec.js(2 failed)
  [BCIN-6512_01] Drag unmapped mdx object into report filter:
    ✗ run_1
      - Failed: Screenshot "foo" doesn't match the baseline.
        at takeScreenshot (/home/jenkins/tests/TakeScreenshot.ts:36:30)
    ✗ run_2
      - Failed: Screenshot "foo" doesn't match the baseline.
        at takeScreenshot (/home/jenkins/tests/TakeScreenshot.ts:36:30)
  [BCIN-6512_02] Drag mapped mdx object into report filter:
    ✗ run_1
      - Failed: Screenshot "bar" doesn't match the baseline.
        at takeScreenshot (/home/jenkins/tests/TakeScreenshot.ts:36:30)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(2)
    expect(result[0].tcId).toBe('BCIN-6512_01')
    expect(result[0].specFile).toBe('mdx/ReportEditor_mdxReportFilter.spec.js')
    expect(result[0].errorMsg).toBe('Screenshot "foo" doesn\'t match the baseline.')
    expect(result[1].tcId).toBe('BCIN-6512_02')
    expect(result[1].errorMsg).toBe('Screenshot "bar" doesn\'t match the baseline.')
  })

  it('parses BCIN-style IDs with corrupted run marker (U+FFFD replacement chars)', () => {
    // Jenkins sometimes sends ✗ (U+2717) bytes that Node decodes as U+FFFD when encoding mismatches
    const corruptedMark = '\ufffd\ufffd\ufffd'
    const log = `
============================== Failed Summary ==============================
mdx/ReportEditor_mdxReportFilter.spec.js(1 failed)
- BCIN-6512_01

------------------------------ Failed Detail ------------------------------
  [BCIN-6512_01] Drag unmapped mdx object into report filter:
    ${corruptedMark} run_1
      - Failed: Screenshot doesn't match. Visit http://10.23.33.4:3000/projects/wdio_ci/suites/mdx-report-filter/runs/271#test_6377684 for details.
    ${corruptedMark} run_2
      - Failed: Screenshot doesn't match. Visit http://10.23.33.4:3000/projects/wdio_ci/suites/mdx-report-filter/runs/273#test_6378137 for details.
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].tcId).toBe('BCIN-6512_01')
    // Picks the LAST failed run (run_2)
    expect(result[0].spectreUrl).toBe('http://10.23.33.4:3000/projects/wdio_ci/suites/mdx-report-filter/runs/273#test_6378137')
  })

  it('parses bare TC ID with no separator (TC followed by digits only)', () => {
    const log = `
====== Failed Summary ======
- Bare.spec.js (1 failed)
  - TC97485
Failed test cases: TC97485

====== Failed Detail ======
[TC97485]
- ✗ run_1
  - Failed: bare id failure
    at Context.<anonymous> (specs/Bare.spec.js:5:3)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].tcId).toBe('TC97485')
    expect(result[0].errorMsg).toBe('bare id failure')
  })

  it('captures spectreUrl from earlier run when last run is a script error', () => {
    const log = `
====== Failed Summary ======
- Foo.spec.js (1 failed)
  - TC123_01

====== Failed Detail ======
[TC123_01]
- ✗ run_1
  - Failed: Screenshot "toolbar" doesn't match the baseline.
  - Spectre: http://spectre.internal/projects/proj/suites/10/runs/99#test_1
    at takeScreenshot (TakeScreenshot.ts:36:30)
- ✗ run_2
  - Failed: Error: element is not clickable at this point
    at Context.<anonymous> (specs/Foo.spec.js:50:5)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].errorMsg).toBe('element is not clickable at this point')
    expect(result[0].spectreUrl).toBe('http://spectre.internal/projects/proj/suites/10/runs/99#test_1')
  })

  it('returns spectreUrl from most recent run that has one when last run has no URL', () => {
    const log = `
====== Failed Summary ======
- Foo.spec.js (1 failed)
  - TC123_01

====== Failed Detail ======
[TC123_01]
- ✗ run_1
  - Failed: Screenshot "toolbar" doesn't match the baseline.
  - Spectre: http://spectre.internal/projects/proj/suites/10/runs/99#test_1
    at takeScreenshot (TakeScreenshot.ts:36:30)
- ✗ run_2
  - Failed: Screenshot "toolbar" doesn't match the baseline.
  - Spectre: http://spectre.internal/projects/proj/suites/10/runs/100#test_2
    at takeScreenshot (TakeScreenshot.ts:36:30)
- ✗ run_3
  - Failed: Error: element is not clickable at this point
    at Context.<anonymous> (specs/Foo.spec.js:50:5)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].spectreUrl).toBe('http://spectre.internal/projects/proj/suites/10/runs/100#test_2')
    expect(result[0].errorMsg).toBe('element is not clickable at this point')
  })

  it('prefers assertion error over screenshot error when both appear in the same run', () => {
    const log = `
====== Failed Summary ======
- customapp/CustomAppShowToolBar.spec.js (1 failed)
  - TC76714

====== Failed Detail ======
[TC76714]
- ✗ run_1
  - Failed: Screenshot "TC78888_01 - Custom info window" doesn't match the baseline. Visit http://spectre.internal/projects/p/suites/1/runs/1#test_1 for details.
  - Failed: In default app, Download Dossier button shows up is expected to be true, instead we have false
    at Context.<anonymous> (specs/customapp/CustomAppShowToolBar.spec.js:45:5)
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].errorMsg).toBe(
      'In default app, Download Dossier button shows up is expected to be true, instead we have false'
    )
    expect(result[0].spectreUrl).toBe(
      'http://spectre.internal/projects/p/suites/1/runs/1#test_1'
    )
  })

  it('strips leading "Error: " from failed message text', () => {
    const log = `
====== Failed Summary ======
- Foo.spec.js (1 failed)
  - TC10001

====== Failed Detail ======
[TC10001]
  ✗ run_1
    - Failed: Error: visual mismatch at toolbar
`
    const result = parseConsoleSummary(log)
    expect(result).toHaveLength(1)
    expect(result[0].errorMsg).toBe('visual mismatch at toolbar')
  })
})
