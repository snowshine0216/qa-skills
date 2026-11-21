// `schedule due` fixReady (SPEC-actions F5 "Candidates"), I/O edge: the profile's recent runs as the report reads
// them (actions/recentRunsIo.mjs), then fix/ready.mjs. Nothing is ready in a plan-only profile (a person runs
// the fix) and nothing while approvals.jsonl or outcomes.jsonl is unreadable (it could hide an open PR).
// fixReadyIn takes the recent runs already read (schedule due reads them once; Checkpoint F O3).
import { recentIndicatedRuns } from '../actions/recentRunsIo.mjs'
import { fixPolicyOf } from '../handoff/policy.mjs'
import { fixReadyOf } from './ready.mjs'

export const isApprovedDraft = (profile) => fixPolicyOf(profile).mode === 'approved-draft'

/** Pure: recent = recentIndicatedRuns' result (null when not read). */
export const fixReadyIn = (recent, profile) => (isApprovedDraft(profile) && recent !== null && !recent.invalid
  ? fixReadyOf(recent.runs, recent.today, fixPolicyOf(profile).maxPerRun)
  : [])

/** @returns {Promise<{ runId, runDir, caseId, tcId, job, approvedAt }[]>} oldest approval first, at most maxPerRun */
export const fixReadyFor = async ({ dataRoot, profile, now }) =>
  (isApprovedDraft(profile) ? fixReadyIn(await recentIndicatedRuns({ dataRoot, profile, now }), profile) : [])
