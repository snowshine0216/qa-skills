// Session C's deterministic part, run by scheduled.sh after the session (SPEC-actions "Clarified in F5": the agent
// only writes the ticket files; the scheduler files), I/O edge: `run.sh file --run <run> --case <id>` for every case
// the gate listed before the session (fileReady), the run folder derived from the caseId (never taken from a file
// the agent can reach). A case left without a result newer than the session start is recorded failed
// (`file --status failed`): "session ended without a result (exit N | timeout)", or the refusal of `file`.
// Returns { exitCode: 0 when every case has a fresh result from its attempt, 1 when one had to be settled, cases }.
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { readResult } from '../actions/resultsIo.mjs'
import { fileCommand } from '../cli/file.mjs'
import { endingOfSession } from '../fix/chain.mjs'

const runDirOf = (dataRoot, caseId) => runFolderOf(dataRoot, runIdOfCaseId(caseId))

const freshSince = async (dataRoot, caseId, since) => {
  const result = await readResult(runDirOf(dataRoot, caseId), 'jira', caseId)
  return result?.at != null && String(result.at) >= String(since)
}

const fileOne = async (ctx, caseId, { sessionExit, since }) => {
  const base = ['--run', runDirOf(ctx.dataRoot, caseId), '--case', caseId]
  const out = await fileCommand(base, { ...ctx.deps, env: { ...ctx.env, AUTOMATION_REVIEW_SESSION_CASE: caseId } })
  if (await freshSince(ctx.dataRoot, caseId, since)) return { caseId, status: out.status, settled: false }
  const reason = endingOfSession(sessionExit)?.reason ?? `run.sh file ended without a result (${out.error ?? 'no result file'})`
  const settled = await fileCommand([...base, '--status', 'failed', '--reason', reason], ctx.deps)
  return { caseId, status: settled.status ?? 'unrecorded', settled: true, reason }
}

/** ctx: { dataRoot, env, deps }; caseIds: the gate's fileReady before the session. */
export const finishFile = async (ctx, caseIds, session) => {
  const cases = []
  for (const caseId of caseIds) cases.push(await fileOne(ctx, caseId, session))
  return { exitCode: cases.some((c) => c.settled) ? 1 : 0, cases }
}
