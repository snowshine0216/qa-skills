// Owner gates (SPEC-handoff): `approve` and `handoff status`.
//   approve --run <dir> --case <caseId> --for diagnose|jira|hand-action|fix --note "<owner words>" [--cluster]
//     Run only when the owner asks, with the owner's own words as --note. Under the profile lock:
//     the approvals registry is read first (invalid → exit 1, nothing written), one Approval per
//     caseId is appended (--cluster: every caseId of the case's cluster in that run, each naming
//     the cluster), then the run's packets and QUEUE.md are regenerated (the state stays
//     handed-off). A run that is not handed off yet is refused (exit 1), also when it changed
//     while waiting for the lock (run.json is re-read inside it and saved from that copy).
//     --for hand-action also takes an open POSSIBLE PROD call of an earlier run of the profile
//     (approveScope.mjs); hand on this run then approves that TC's steps. Nothing is sent, filed or fixed.
//     --for jira | fix are gated on the case's ticket / fix state (approveGate.mjs, SPEC-actions F3):
//     refused (exit 1, nothing written) unless awaiting-approval or failed; --cluster skips the other siblings.
//     --for jira | fix are also taken on an awaiting-hand or re-rendered run: there the approval is recorded
//     without rebuilding handoff/ (hand/, its manifest and sha256 untouched; run.json unchanged).
//     After recording, the report is re-rendered in place (state kept; the earlier page in versions/; a
//     re-rendered run keeps its hand results), so its Action column shows the approval at once; a failed
//     re-render is exit 1 RENDER_FAILED (approval kept). Then the canonical page is verified
//     (`publish` { path, sha256, action }; a failed verification is exit 2 PUBLISH_FAILED, the approval kept).
//   handoff status --run <dir>
//     Read-only: QUEUE.md in the JSON line.
// Exit 0 ok · 1 usage / validation / state · 2 environment (lock held, PUBLISH_FAILED).
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { API_VERSION } from '../../../../../lib/qa-review/index.mjs'
import { HANDOFF_DIR, readApprovals } from '../handoff/io.mjs'
import { QUEUE_FILE } from '../handoff/queue.mjs'
import { dataRootOf, isDirectDescendant } from '../runstate/dataRoot.mjs'
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { realpath } from 'node:fs/promises'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { gateApproval } from './approveGate.mjs'
import { caseScope, casesDirFor } from './approveScope.mjs'
import { APPROVE_USAGE, HANDOFF_USAGE, minutesOf, parseApproveArgs, parseHandoffArgs } from './approveArgs.mjs'
import { recordAndRegenerate, recordOnly } from './approveWrite.mjs'
import { runDefaults } from './runDeps.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')
const where = (command, runDir, run) => ({ command, runDir, runId: run.runId, state: run.state })

/** run.json of the run folder, or a NOT_A_RUN body (also used by `file`). */
const canonical = (path) => realpath(path).catch(() => resolve(path))

/**
 * A run folder a verb may act on: a readable run.json whose folder IS the data root's folder of its runId
 * (<dataRoot>/output/automation-review/<profile>/<folder>, profile matching), the data root from the env only
 * (runstate/dataRoot.mjs). Anything else is RUN_NOT_IN_DATA_ROOT, before any registry is read.
 * @returns {Promise<{ runDir, run, dataRoot } | { error }>}
 */
export const openRun = async (command, runArg, env) => {
  const runDir = resolve(runArg)
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (run?.apiVersion !== 'automation-review/v1') return { error: { exitCode: 1, command, error: 'NOT_A_RUN', message: `no readable automation-review run.json in ${runDir}`, runDir } }
  const dataRoot = await canonical(dataRootOf(env))
  const expected = runFolderOf(dataRoot, run.runId)
  const direct = expected !== null && await isDirectDescendant(dataRoot, expected)
  const own = direct && run.profile === run.runId.split(':')[0] && (await canonical(runDir)) === (await canonical(expected))
  if (!own) return { error: { exitCode: 1, command, error: 'RUN_NOT_IN_DATA_ROOT', message: `${runDir} is not the data root's folder of run ${run.runId} (${expected})`, runDir } }
  return { runDir, run, dataRoot }
}

/** Pure: the Approval records for the approved case (and its cluster siblings with --cluster). */
export const approvalRecords = ({ cases, kase, args, approvedAt }) => {
  const covered = args.cluster ? cases.filter((c) => c.cluster === kase.cluster).map((c) => c.caseId).toSorted() : [kase.caseId]
  return covered.map((caseId) => ({
    apiVersion: API_VERSION, kind: 'Approval', caseId, for: args.for, note: args.note, approvedAt, by: 'owner',
    ...(args.cluster ? { cluster: kase.cluster } : {}), ...(minutesOf(args.minutes) > 0 ? { minutes: minutesOf(args.minutes) } : {}),
  }))
}

const caseNotInRun = (caseId, run) => ({ exitCode: 1, error: 'CASE_NOT_IN_RUN', message: `${caseId} is not a caseId of run ${run.runId} (hand-action also takes an open call of an earlier run of the profile)` })

// SPEC-actions F3: jira / fix approvals are also taken after the handoff (awaiting-hand, re-rendered);
// diagnose and hand-action keep the handed-off rule.
const ACTION_RUN_STATES = Object.freeze(['handed-off', 'awaiting-hand', 're-rendered'])
const runStatesFor = (kind) => (['jira', 'fix'].includes(kind) ? ACTION_RUN_STATES : ['handed-off'])
const approvableRun = (run, kind) => runStatesFor(kind).includes(run.state)

const notHandedOff = (run, kind) => ({
  exitCode: 1, error: 'NOT_HANDED_OFF', state: run.state,
  message: `run is at ${run.state}; approve --for ${kind} needs a ${runStatesFor(kind).join(' / ')} run (run resume first)`,
})

/** Under the profile lock: re-read run.json, check it again, gate the case, then record (approveWrite.mjs). */
export const approveLocked = (d, ctx, args) => async () => {
  const run = (await readJsonOrNull(join(ctx.runDir, 'run.json'))) ?? ctx.run
  if (!approvableRun(run, args.for)) return notHandedOff(run, args.for)
  const { dataRoot } = ctx
  const current = await readApprovals(dataRoot)
  if (!current.ok) return { exitCode: 1, error: 'INVALID_APPROVALS', path: current.path, errors: current.errors }
  const scope = caseScope(args.case, run, args.for)
  if (scope === null) return caseNotInRun(args.case, run)
  const where = await casesDirFor({ scope, caseId: args.case, runDir: ctx.runDir, run, dataRoot, profile: ctx.profile })
  if (where.error) return where.error
  const cases = await readCases(where.casesDir)
  const kase = cases.find((c) => c.caseId === args.case)
  if (!kase) return { exitCode: 1, error: 'CASE_NOT_FOUND', message: `no case ${args.case} in ${where.casesDir}` }
  const gate = await gateApproval({ runDir: ctx.runDir, run, cases, args, profile: ctx.profile, dataRoot })
  if (gate.error) return gate.error
  const records = approvalRecords({ cases: gate.cases, kase, args, approvedAt: isoNow(d.now) })
  const write = run.state === 'handed-off' ? recordAndRegenerate : recordOnly
  const out = await write({ ctx, run, args, scope, dataRoot, records })
  if (out.error) return out.error
  return {
    exitCode: 0, state: out.state, approved: records.map((a) => a.caseId), for: args.for, ...(args.cluster ? { cluster: kase.cluster } : {}),
    path: out.path, ...(gate.skipped.length > 0 ? { skipped: gate.skipped } : {}), ...out.body,
  }
}

export const approveCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseApproveArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'approve', error: 'USAGE', errors: parsed.errors, usage: APPROVE_USAGE }
  const opened = await openRun('approve', parsed.args.run, d.env)
  if (opened.error) return opened.error
  const { runDir, run } = opened
  const at = where('approve', runDir, run)
  if (!approvableRun(run, parsed.args.for)) return { ...at, ...notHandedOff(run, parsed.args.for) }
  if (caseScope(parsed.args.case, run, parsed.args.for) === null) return { ...at, ...caseNotInRun(parsed.args.case, run) }
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, ...at, error: loaded.error, errors: loaded.errors }
  const ctx = {
    runDir, run, profile: loaded.profile, clock: d.now, deps: d, afterStateSaved: d.afterStateSaved, dataRoot: opened.dataRoot, env: d.env, home: d.home,
    qe: d.env?.AUTOMATION_REVIEW_QE || undefined, renderRun: d.renderRun,
  }
  const locked = await withProfileLock(dirname(runDir), run.profile, approveLocked(d, ctx, parsed.args))
  if (locked.held) return { exitCode: 2, ...at, error: 'LOCK_HELD', message: `profile ${run.profile} is locked by another run`, holder: locked.holder }
  return { ...at, ...locked.value }
}

const readQueue = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

export const handoffCommand = async (argv, deps = {}) => {
  const parsed = parseHandoffArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'handoff', error: 'USAGE', errors: parsed.errors, usage: HANDOFF_USAGE }
  const opened = await openRun('handoff status', parsed.args.run, (deps.env ?? process.env))
  if (opened.error) return opened.error
  const at = where('handoff status', opened.runDir, opened.run)
  const queuePath = join(opened.runDir, HANDOFF_DIR, QUEUE_FILE)
  const queue = await readQueue(queuePath)
  if (queue === null) return { exitCode: 1, ...at, error: 'NO_QUEUE', message: `no ${HANDOFF_DIR}/${QUEUE_FILE} yet: the run hands off at the end of run/resume` }
  return { exitCode: 0, ...at, queuePath, queue, handoff: opened.run.handoff ?? null }
}
