// The deterministic halves of sessions C and D, as scheduled.mjs verbs (SPEC-actions "Clarified in F5": the agent
// writes, the scheduler acts). scheduled.sh runs them; no agent's tool list names them. Every case is checked
// against the profile, and every path is derived from the caseId (fix/chainIo.mjs, file/finishIo.mjs):
//   prepare-fix  the case must be in fixReady now; the worktree verb and the public case view
//   finish-fix   the chain after session D (or the "session ended without a result" record)
//   settle-fix   failed, when the killed chain left no result newer than the session start
//   finish-file  run.sh file for every case of the gate's fileReady (read from the pre-session due.json)
// Each prints one JSON line and exits 0 (every case has a fresh result of its own) or 1 (one had to be settled,
// or the case is refused).
import { readFile } from 'node:fs/promises'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { finishFile } from '../file/finishIo.mjs'
import { finishFix, prepareFix, settleFix } from '../fix/chainIo.mjs'
import { fixReadyFor } from '../fix/readyIo.mjs'
import { loadProfile } from '../runstate/loadProfile.mjs'

const print = (d, body) => {
  d.write(`${JSON.stringify(body)}\n`)
  return body.exitCode
}

const ctxOf = (d, dataRoot) => ({ dataRoot, env: d.env, deps: { env: d.env, now: d.now, profilesDir: d.profilesDir } })
const ofProfile = (caseId, profile) => runIdOfCaseId(caseId)?.split(':')[0] === profile

const refused = (d, verb, message) => print(d, { exitCode: 1, verb, error: 'REFUSED', message })

const prepare = async (d, a, dataRoot) => {
  const loaded = await loadProfile(a.profile, d.profilesDir)
  if (!loaded.ok) return refused(d, 'prepare-fix', loaded.errors.join('; '))
  const ready = await fixReadyFor({ dataRoot, profile: loaded.profile, now: d.now() })
  if (!ready.some((e) => e.caseId === a.case)) return refused(d, 'prepare-fix', `${a.case} is not in fixReady`)
  return print(d, { verb: 'prepare-fix', caseId: a.case, ...(await prepareFix(ctxOf(d, dataRoot), a.case)) })
}

const finish = async (d, a, dataRoot) => {
  if (!ofProfile(a.case, a.profile)) return refused(d, 'finish-fix', `${a.case} is not a case of ${a.profile}`)
  const out = await finishFix(ctxOf(d, dataRoot), a.case, { sessionExit: a.sessionExit, since: a.startedAt })
  return print(d, { verb: 'finish-fix', caseId: a.case, exitCode: out.exitCode, status: out.status })
}

const settle = async (d, a, dataRoot) => {
  if (!ofProfile(a.case, a.profile)) return refused(d, 'settle-fix', `${a.case} is not a case of ${a.profile}`)
  const out = await settleFix(ctxOf(d, dataRoot), a.case, { since: a.startedAt, reason: a.reason })
  return print(d, { verb: 'settle-fix', caseId: a.case, exitCode: out.exitCode, status: out.status })
}

const readyIdsOf = async (path, profile) => {
  const due = JSON.parse(await readFile(path, 'utf8'))
  return (due.fileReady ?? []).map((e) => e.caseId).filter((id) => ofProfile(id, profile))
}

const finishFiles = async (d, a, dataRoot) => {
  const ids = await readyIdsOf(a.due, a.profile).catch(() => null)
  if (ids === null) return refused(d, 'finish-file', `${a.due} is not the gate's due.json`)
  const out = await finishFile(ctxOf(d, dataRoot), ids, { sessionExit: a.sessionExit, since: a.startedAt })
  return print(d, { verb: 'finish-file', ...out })
}

export const CHAIN_VERBS = Object.freeze({ 'prepare-fix': prepare, 'finish-fix': finish, 'settle-fix': settle, 'finish-file': finishFiles })
