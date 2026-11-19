import { describe, expect, it } from 'vitest'
import { classifyFile, dateFromPath } from '../../../lib/readers/grok/classify.mjs'

describe('classifyFile', () => {
  it.each([
    ['20261106-afternoon/afternoon-review-2026-11-06-summary.json', 'summary'],
    ['20261030-reporteditor/handoff_summary.json', 'summary'],
    ['20261110-afternoon/HAND-REPORT.md', 'hand-report'],
    ['20261030-reporteditor/HAND-9416-RECHECK.md', 'hand-report'],
    ['20261026-afternoon/REPORT.md', 'hand-report'],
    ['rfv-20261024/REPORT.md', 'verification-report'],
    ['20261027-rfv/REPORT.md', 'verification-report'],
    ['BCIN-10526/HAND-VALIDATE.md', 'verification-report'],
    ['20261114-validation/VALIDATION-RESULTS.md', 'verification-report'],
    ['reporteditor-20261028/UNDOREDO_IMPLEMENT_SUMMARY.md', 'implement'],
    ['snapshot-aft1027-20261027/PUSH_SUMMARY.md', 'push'],
    ['20261030-reporteditor/handoff-qa-automation-review-20261030.md', 'handoff'],
    ['snapshot-aft1027-20261027/OWNER_SUMMARY.md', 'owner-summary'],
    ['aft1019/LibraryHome.json', 'jenkins-view'],
    ['aft1026/customapp.json', 'jenkins-view'],
    ['r1020/view.json', 'jenkins-view'],
    ['20261026-afternoon.tar.gz', 'archive'],
    ['aft1019/shots.tgz', 'archive'],
    ['20261029-reporteditor/parse_summary.json', 'helper'],
    ['reporteditor-2026-10-27/parsed-summary.json', 'helper'],
    ['20261026-repro-ci-users/runs/TC92703-run2/summary.json', 'helper'],
    ['20261026-repro-ci-users/runs/TC95516_02-run1/run1-summary.json', 'helper'],
    ['20261030-folderlevelsharing-29/extract/summary.json', 'helper'],
    ['20261106-afternoon/work/extract_summary.json', 'helper'],
    ['flake-plan-20261026/Tooltips_TC95516_02/extract/parsed_summary.json', 'helper'],
    ['folderlevelsharing-29-20261027/wdio-logs/batch-summary.json', 'helper'],
    ['review-html/afternoon-review-2026-11-10.html', 'review-html'],
    ['review-html/reporteditor-review-2026-10-30.html', 'review-html'],
    ['review-html/afternoon-review-2026-10-26-ref.html', 'review-html'],
    ['20261030-reporteditor/reporteditor-review-2026-10-30.html', 'review-html'],
    ['review-html/reporteditor-review-2026-10-30.prior.html', 'superseded'],
    // automation-review's publish copies (SPEC-scorecard-areview §1): read from its own run folders instead.
    ['review-html/areview-reporteditor-2026-11-19.html', 'areview-publish-copy'],
    ['review-html/areview-afternoon-2026-11-18-1a2b3c4d.prior.html', 'areview-publish-copy'],
    ['20261110-bcin7840-firstopen-rca/spectre-144.html', 'ignore'],
    ['20261110-afternoon/evidence/TC1/01.png', 'ignore'],
    ['20261110-afternoon/specs/a.spec.js', 'ignore'],
    ['20261114-validation/harness/node_modules/x/package.json', 'ignore'],
  ])('%s → %s', (path, kind) => expect(classifyFile(path)).toBe(kind))
})

describe('dateFromPath', () => {
  it.each([
    ['20261030-reporteditor/handoff_summary.json', '2026-10-30'],
    ['afternoon-2026-10-29/x.json', '2026-10-29'],
    ['aft1027/x.json', '2026-10-27'],
    ['r1019/view.json', '2026-10-19'],
    ['wdio-1016/stage/x', '2026-10-16'],
    ['rfv-20261023/REPORT.md', '2026-10-23'],
    ['snapshot-aft1027-20261027/OWNER_SUMMARY.md', '2026-10-27'],
    ['20261026-afternoon.tar.gz!./REPORT.md', '2026-10-26'],
    ['qa-runs/BCED-7586/x', null],
    ['20261110-afternoon.tgz!./20261106-afternoon/afternoon-review-x-summary.json', '2026-11-06'],
    ['12011106-afternoon/x.json', null],
    ['aft1106/x.json', '2026-11-06'],
  ])('%s → %s', (path, date) => expect(dateFromPath(path)).toBe(date))
})
