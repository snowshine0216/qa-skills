// The pre-session due.json scheduled.sh saved (`schedule due` output), I/O edge. Session C's prompt and the
// finish-file verb after it both read its fileReady, so the agent writes ticket files for exactly the cases the
// scheduler files (Checkpoint F O2). Entries of another profile are dropped; an unreadable file throws.
import { readFile } from 'node:fs/promises'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'

export const ofProfile = (caseId, profile) => runIdOfCaseId(caseId)?.split(':')[0] === profile

/** @returns {Promise<{ runId, runDir, caseId, tcId, evidence }[]>} the due.json fileReady entries of the profile */
export const readDueFileReady = async (path, profile) => {
  const due = JSON.parse(await readFile(path, 'utf8'))
  return (Array.isArray(due.fileReady) ? due.fileReady : []).filter((e) => typeof e?.caseId === 'string' && ofProfile(e.caseId, profile))
}
