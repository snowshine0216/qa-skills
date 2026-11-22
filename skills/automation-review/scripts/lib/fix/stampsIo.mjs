// The fix window's session stamps (SPEC-verify-areview-cost §4.3 capture 2, D5), I/O edge: automation-review-fix
// in the case's fix folder handoff/fix/<slug>/receipts/ (the folder derived from the caseId, created at the start):
//   stampFixStart     prepare-fix, before the worktree
//   stampFixEndAfter  finish-fix / settle-fix, after the chain (also when it throws)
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
