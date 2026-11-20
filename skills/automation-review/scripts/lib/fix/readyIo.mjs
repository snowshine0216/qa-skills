// `schedule due` fixReady (SPEC-actions F5 "Candidates"), I/O edge: the profile's recent runs as the report reads
// them (actions/recentRunsIo.mjs), then fix/ready.mjs. Nothing is ready in a plan-only profile (a person runs
// the fix) and nothing while approvals.jsonl or outcomes.jsonl is unreadable (it could hide an open PR).
import { recentIndicatedRuns } from '../actions/recentRunsIo.mjs'
import { fixPolicyOf } from '../handoff/policy.mjs'
import { fixReadyOf } from './ready.mjs'

/** @returns {Promise<{ runId, runDir, caseId, tcId, job, approvedAt }[]>} oldest approval first, at most maxPerRun */
export const fixReadyFor = async ({ dataRoot, profile, now }) => {
  const policy = fixPolicyOf(profile)
  if (policy.mode !== 'approved-draft') return []
  const { today, runs, invalid } = await recentIndicatedRuns({ dataRoot, profile, now })
  return invalid ? [] : fixReadyOf(runs, today, policy.maxPerRun)
}
