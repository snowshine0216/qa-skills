// The unattended-fix layout shared by automation-review and qa-wdio-fix-jobs (SPEC-actions "Clarified in F5"):
// one key per caseKey (job + TC, not the TC alone), its branch, worktree, push record and fix run folder.
import { describe, expect, it } from 'vitest'
import { fixBranchOf, fixDirOf, fixKeyOf, fixPushRecordOf, fixWorktreeOf } from '../fixLayout.mjs'

const KEY = 'wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02'

describe('fix layout', () => {
  it('keys by job and TC, safe as a ref and a folder name', () => {
    expect(fixKeyOf(KEY)).toBe('LibraryWeb_Report_DerivedElements-BCIN-152_02')
    expect(fixKeyOf('wdio-jenkins:Custom App.Web (1):TC1')).toBe('Custom-App-Web--1--TC1')
    expect(fixKeyOf('wdio-jenkins:A:TC1')).not.toBe(fixKeyOf('wdio-jenkins:B:TC1'))
  })

  it('branch, worktree, push record and fix run folder', () => {
    expect(fixBranchOf('afternoon', KEY)).toBe('areview/afternoon/LibraryWeb_Report_DerivedElements-BCIN-152_02')
    expect(fixWorktreeOf('/d', 'afternoon', KEY)).toBe('/d/output/automation-review/fix-worktrees/afternoon/LibraryWeb_Report_DerivedElements-BCIN-152_02')
    expect(fixPushRecordOf('/d', 'afternoon', KEY)).toBe('/d/output/automation-review/fix-worktrees/afternoon/LibraryWeb_Report_DerivedElements-BCIN-152_02.push.json')
    expect(fixDirOf('/d/r', 'afternoon:2026-11-19:wdio-jenkins:J:TC1')).toBe('/d/r/handoff/fix/afternoon_2026-11-19_wdio-jenkins_J_TC1')
  })

  it('refuses a malformed caseKey', () => {
    expect(() => fixKeyOf('nope')).toThrow(/caseKey/)
  })
})
