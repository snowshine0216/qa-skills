// `schedule due` fileReady (SPEC-actions F4 "Ready"), I/O edge: the profile's recent runs as the report reads
// them (actions/recentRunsIo.mjs), then file/ready.mjs. Nothing is ready while handoff.jira lacks project /
// issueType, and nothing while approvals.jsonl or outcomes.jsonl is unreadable.
import { recentIndicatedRuns } from '../actions/recentRunsIo.mjs'
import { jiraConfigured } from '../handoff/policy.mjs'
import { fileReadyOf } from './ready.mjs'

/** @returns {Promise<{ runId, runDir, caseId, tcId, evidence }[]>} newest run first */
export const fileReadyFor = async ({ dataRoot, profile, now }) => {
  if (!jiraConfigured(profile)) return []
  const { today, runs, invalid } = await recentIndicatedRuns({ dataRoot, profile, now })
  return invalid ? [] : fileReadyOf(runs, today)
}
