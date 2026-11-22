// The interactive fix's start stamp and its output check (`run.sh fix` / `run.sh fix-resume`), I/O edge:
//   writeFixSession  <fixDir>/fix-session.json { caseId, startedAt, manifest }, written by `fix` after the worktree;
//                    startedAt is fix-resume's "since" (a result at or after it is this fix's own, chainIo freshSince)
//   readFixSession   the stamp of this case, or null (missing, unreadable, another case)
//   planSince        the agent's work/fix_plan.json exists and was written at or after startedAt (a plan of an earlier
//                    attempt is not this dispatch's output)
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../runstate/runFolder.mjs'

export const FIX_SESSION_FILE = 'fix-session.json'

export const writeFixSession = (fixDir, session) => writeJsonAtomic(join(fixDir, FIX_SESSION_FILE), session)

export const readFixSession = async (fixDir, caseId) => {
  try {
    const session = JSON.parse(await readFile(join(fixDir, FIX_SESSION_FILE), 'utf8'))
    return session?.caseId === caseId && typeof session.startedAt === 'string' ? session : null
  } catch {
    return null
  }
}

export const planSince = async (planPath, startedAt) => {
  const info = await stat(planPath).catch(() => null)
  return info !== null && info.isFile() && info.mtimeMs >= Date.parse(startedAt)
}
