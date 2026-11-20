// The values session D's prompt and Edit rules are filled with (scheduled/prompts/session-d.md, SPEC-actions
// "Clarified in F5"), pure: the agent only reads and edits, so these are files and folders, no command.
import { describe, expect, it } from 'vitest'
import { fixSessionVars } from '../../lib/fix/readyPrompt.mjs'

const entry = {
  runId: 'afternoon:2026-11-19', runDir: '/data/output/automation-review/afternoon/2026-11-19',
  caseId: 'afternoon:2026-11-19:wdio-jenkins:LibraryHome:TC76714', tcId: 'TC76714', job: 'LibraryHome', approvedAt: '2026-11-20T09:00:00Z',
}

describe('fixSessionVars', () => {
  it('names the case, its files, the fix folder and worktree (key per caseKey), derived from the entry only', () => {
    const fixDir = `${entry.runDir}/handoff/fix/afternoon_2026-11-19_wdio-jenkins_LibraryHome_TC76714`
    expect(fixSessionVars({ entry, profileId: 'afternoon', dataRoot: '/data', build: 812 })).toEqual({
      CASE_ID: entry.caseId, TC: 'TC76714', JOB: 'LibraryHome', APPROVED_AT: '2026-11-20T09:00:00Z', RUN_DIR: entry.runDir,
      FIX_PACKET: `${fixDir}.md`, FIX_DIR: fixDir, PLAN: `${fixDir}/work/fix_plan.json`, PUBLIC_CASE: `${fixDir}/work/case.public.json`,
      CONSOLE: `${entry.runDir}/evidence/_consoles/LibraryHome_812.redacted.txt`,
      WORKTREE: '/data/output/automation-review/fix-worktrees/afternoon/LibraryHome-TC76714',
      BRANCH: 'areview/afternoon/LibraryHome-TC76714',
    })
  })
})
