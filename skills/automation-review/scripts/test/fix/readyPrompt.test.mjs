// The values session D's prompt is filled with (scheduled/prompts/session-d.md, SPEC-actions F5), pure: one
// approved case, its run, the fix run folder, the fresh worktree and branch, the web-dossier checkout and CI.
import { describe, expect, it } from 'vitest'
import { fixSessionVars } from '../../lib/fix/readyPrompt.mjs'

const profile = { id: 'afternoon', ci: 'web_dossier_ci', testRepo: { path: '~/Documents/Repository/web-dossier', branch: 'm2021', specRoot: 'tests/wdio' } }
const entry = {
  runId: 'afternoon:2026-11-19', runDir: '/data/output/automation-review/afternoon/2026-11-19',
  caseId: 'afternoon:2026-11-19:wdio-jenkins:LibraryHome:TC76714', tcId: 'TC76714', job: 'LibraryHome', approvedAt: '2026-11-20T09:00:00Z',
}

describe('fixSessionVars', () => {
  it('every value the prompt names, shell-safe', () => {
    expect(fixSessionVars({ entry, profile, dataRoot: '/data', home: '/Users/u', slugOf: () => 'libraryhome-tc76714' })).toEqual({
      CASE_ID: entry.caseId, TC: 'TC76714', JOB: 'LibraryHome', APPROVED_AT: '2026-11-20T09:00:00Z',
      RUN_DIR: entry.runDir,
      FIX_PACKET: `${entry.runDir}/handoff/fix/libraryhome-tc76714.md`,
      FIX_DIR: `${entry.runDir}/handoff/fix/libraryhome-tc76714`,
      PLAN: `${entry.runDir}/handoff/fix/libraryhome-tc76714/work/fix_plan.json`,
      WORKTREE: '/data/output/automation-review/fix-worktrees/afternoon/TC76714',
      BRANCH: 'areview/afternoon/TC76714', BASE: 'm2021', WEB_DOSSIER: '/Users/u/Documents/Repository/web-dossier', CI: 'web_dossier_ci',
    })
  })

  it('quotes a path with a space', () => {
    const vars = fixSessionVars({ entry: { ...entry, runDir: '/d/my runs/2026-11-19' }, profile, dataRoot: '/data', home: '/Users/u', slugOf: () => 's' })
    expect(vars.RUN_DIR).toBe("'/d/my runs/2026-11-19'")
    expect(vars.PLAN).toBe("'/d/my runs/2026-11-19/handoff/fix/s/work/fix_plan.json'")
  })
})
