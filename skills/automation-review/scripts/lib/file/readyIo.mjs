// `schedule due` fileReady (SPEC-actions F4 "Ready"), I/O edge: the profile's recent runs as the report reads
// them (actions/recentRunsIo.mjs), then file/ready.mjs. Nothing is ready while handoff.jira lacks project /
// issueType, and nothing while approvals.jsonl or outcomes.jsonl is unreadable. fileReadyIn / fileHeldIn take the
// recent runs already read (schedule due reads them once for fileReady, fileHeld and fixReady; Checkpoint F O3).
import { recentIndicatedRuns } from '../actions/recentRunsIo.mjs'
import { jiraConfigured } from '../handoff/policy.mjs'
import { fileHeldOf, fileReadyOf } from './ready.mjs'

const usable = (recent, profile) => jiraConfigured(profile) && recent !== null && !recent.invalid

/** Pure: recent = recentIndicatedRuns' result (null when not read). */
export const fileReadyIn = (recent, profile) => (usable(recent, profile) ? fileReadyOf(recent.runs, recent.today) : [])

/** Pure: the approved filings a later run holds back (Checkpoint F O1), schedule due's fileHeld. */
export const fileHeldIn = (recent, profile) => (usable(recent, profile) ? fileHeldOf(recent.runs, recent.today) : [])

/** @returns {Promise<{ runId, runDir, caseId, tcId, evidence }[]>} newest run first */
export const fileReadyFor = async ({ dataRoot, profile, now }) =>
  (jiraConfigured(profile) ? fileReadyIn(await recentIndicatedRuns({ dataRoot, profile, now }), profile) : [])
