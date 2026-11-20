// The values of session D's prompt (scheduled/prompts/session-d.md, SPEC-actions F5), pure: for one ready case
// (schedule due fixReady) its run folder, the fix packet, the qa-wdio-fix-jobs run folder under handoff/fix/
// (work/ and context/ live there, so the session's Edit rule covers them), the fresh worktree
// (<dataRoot>/output/automation-review/fix-worktrees/<profile>/<tc>), its branch areview/<profile>/<tc>, the
// web-dossier checkout and base branch (profile testRepo) and the CI label. Every value is shell-safe (quoted
// only when needed): the prompt's commands are copied as written.
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { AREVIEW_OUTPUT_DIR } from '../../../../../lib/qa-review/dataRoot.mjs'
import { fixBranchOf } from './compose.mjs'

const SAFE_WORD = /^[A-Za-z0-9_./:@%+=,-]+$/
const shellQuote = (s) => (SAFE_WORD.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)
const expandHome = (path, home) => (path.startsWith('~/') ? join(home, path.slice(2)) : path)

export const fixWorktreeOf = (dataRoot, profileId, tcId) => join(dataRoot, AREVIEW_OUTPUT_DIR, 'fix-worktrees', profileId, tcId)

/** entry: a fixReady entry; home: the user's home folder (testRepo.path may start with ~/). */
export const fixSessionVars = ({ entry, profile, dataRoot, home, slugOf = slug }) => {
  const fixDir = join(entry.runDir, 'handoff', 'fix', slugOf(entry.caseId))
  const raw = {
    CASE_ID: entry.caseId, TC: entry.tcId, JOB: entry.job, APPROVED_AT: entry.approvedAt ?? 'unknown',
    RUN_DIR: entry.runDir, FIX_PACKET: `${fixDir}.md`, FIX_DIR: fixDir, PLAN: join(fixDir, 'work', 'fix_plan.json'),
    WORKTREE: fixWorktreeOf(dataRoot, profile.id, entry.tcId), BRANCH: fixBranchOf(profile.id, entry),
    BASE: profile.testRepo.branch, WEB_DOSSIER: expandHome(profile.testRepo.path, home), CI: profile.ci,
  }
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, shellQuote(String(v))]))
}
