// The unattended-fix layout (SPEC-actions F5, ADR 0055), pure, shared by automation-review (scheduler, fix-record)
// and qa-wdio-fix-jobs (approved-draft verbs), so neither takes a path or a branch from an agent:
//   fixKeyOf         <job>-<tc> of the caseKey (unique per caseKey, safe as a ref segment and a folder name)
//   fixBranchOf      areview/<profile>/<key>
//   fixWorktreeOf    <dataRoot>/output/automation-review/fix-worktrees/<profile>/<key>
//   fixPushRecordOf  …/fix-worktrees/<profile>/<key>.push.json (the last automation push, for --force-with-lease)
//   fixDirOf         <runDir>/handoff/fix/<slug(caseId)> (the qa-wdio-fix-jobs run folder: context/, work/)
import { join } from 'node:path';
import { AREVIEW_OUTPUT_DIR } from './dataRoot.mjs';
import { parseCaseKey, slug } from './ids.mjs';

export const FIX_WORKTREES_DIR = 'fix-worktrees';

export const fixKeyOf = (caseKey) => {
  const parsed = parseCaseKey(caseKey);
  if (!parsed) throw new Error(`not a caseKey: ${JSON.stringify(caseKey)}`);
  return `${parsed.job}-${parsed.tcId}`.replace(/[^A-Za-z0-9_-]/g, '-');
};

export const fixBranchOf = (profileId, caseKey) => `areview/${profileId}/${fixKeyOf(caseKey)}`;
const worktreesOf = (dataRoot, profileId) => join(dataRoot, AREVIEW_OUTPUT_DIR, FIX_WORKTREES_DIR, profileId);
export const fixWorktreeOf = (dataRoot, profileId, caseKey) => join(worktreesOf(dataRoot, profileId), fixKeyOf(caseKey));
export const fixPushRecordOf = (dataRoot, profileId, caseKey) => join(worktreesOf(dataRoot, profileId), `${fixKeyOf(caseKey)}.push.json`);
export const fixDirOf = (runDir, caseId) => join(runDir, 'handoff', 'fix', slug(caseId));
