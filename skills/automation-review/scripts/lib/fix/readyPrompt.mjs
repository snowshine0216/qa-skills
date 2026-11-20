// The values of session D's prompt and of its per-session Edit / Read rules (scheduled/prompts/session-d.md,
// SPEC-actions "Clarified in F5"), pure: for one ready case its run folder, the fix packet, the public case view and
// the redacted console of its failed build, the qa-wdio-fix-jobs run folder (handoff/fix/<slug>: context/, work/),
// the fresh worktree and its branch (lib/qa-review/fixLayout.mjs, a key per caseKey). The agent only reads and edits:
// no value is a command, and none comes from anything the agent wrote.
import { join } from 'node:path'
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { fixBranchOf, fixDirOf, fixWorktreeOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'

const consoleOf = (runDir, job, build) => join(runDir, 'evidence', '_consoles', `${String(job).replace(/[^A-Za-z0-9_-]/g, '_')}_${build}.redacted.txt`)

/** entry: a fixReady entry; build: the case's failed build number. */
export const fixSessionVars = ({ entry, profileId, dataRoot, build }) => {
  const runDir = runFolderOf(dataRoot, runIdOfCaseId(entry.caseId))
  const caseKey = entry.caseId.slice(runIdOfCaseId(entry.caseId).length + 1)
  const fixDir = fixDirOf(runDir, entry.caseId)
  return {
    CASE_ID: entry.caseId, TC: entry.tcId, JOB: entry.job, APPROVED_AT: entry.approvedAt ?? 'unknown', RUN_DIR: runDir,
    FIX_PACKET: `${fixDir}.md`, FIX_DIR: fixDir, PLAN: join(fixDir, 'work', 'fix_plan.json'), PUBLIC_CASE: join(fixDir, 'work', 'case.public.json'),
    CONSOLE: consoleOf(runDir, entry.job, build), WORKTREE: fixWorktreeOf(dataRoot, profileId, caseKey), BRANCH: fixBranchOf(profileId, caseKey),
  }
}
