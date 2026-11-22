// The fix window's session stamps (SPEC-verify-areview-cost §4.3 capture 2, D5), I/O edge: automation-review-fix
// in the case's fix folder handoff/fix/<slug>/receipts/ (the folder derived from the caseId, created at the start):
//   stampFixStart      before the worktree
//   stampFixStartThen  prepare-fix and run.sh fix: the start, the work, and the end too when the work fails or throws
//   stampFixEndAfter   finish-fix / settle-fix / run.sh fix-resume, after the chain (also when it throws)
// Every helper returns warnings (strings), never throws: a stamp never fails a verb.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { fixDirOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { FIX_SKILL } from '../io/stampIo.mjs'
import { stampEndAfter, stampStart } from '../runstate/stamps.mjs'

/** Pure: the case's fix folder, or null for a malformed caseId. */
export const fixStampDirOf = (dataRoot, caseId) => {
  const runDir = runFolderOf(dataRoot, runIdOfCaseId(caseId))
  return runDir ? fixDirOf(runDir, caseId) : null
}

const noFolder = (phase, caseId) => `stamp ${phase}: no fix folder for ${caseId}`

/** @returns {Promise<string[]>} warnings */
export const stampFixStart = async (stampIo, dataRoot, caseId) => {
  const dir = fixStampDirOf(dataRoot, caseId)
  if (!dir) return [noFolder('start', caseId)]
  try {
    await mkdir(join(dir, 'receipts'), { recursive: true })
  } catch (error) {
    return [`stamp start: could not create receipts/ (${error.code ?? 'ERROR'})`]
  }
  return stampStart(stampIo, dir, FIX_SKILL)
}

/** @returns {Promise<{ value, warnings: string[] }>} */
export const stampFixEndAfter = async (stampIo, dataRoot, caseId, work) => {
  const dir = fixStampDirOf(dataRoot, caseId)
  if (!dir) return { value: await work(), warnings: [noFolder('end', caseId)] }
  return stampEndAfter(stampIo, dir, FIX_SKILL, work)
}

const stampFixEnd = async (stampIo, dataRoot, caseId) => (await stampFixEndAfter(stampIo, dataRoot, caseId, async () => null)).warnings

/** Start stamp, the work; a failed work (exitCode not 0) or a throw closes the window; { value, warnings }. */
export const stampFixStartThen = async (stampIo, dataRoot, caseId, work) => {
  const started = await stampFixStart(stampIo, dataRoot, caseId)
  const value = await Promise.resolve().then(work).catch(async (error) => {
    await stampFixEnd(stampIo, dataRoot, caseId)
    throw error
  })
  const ended = value?.exitCode === 0 ? [] : await stampFixEnd(stampIo, dataRoot, caseId)
  return { value, warnings: [...started, ...ended] }
}
