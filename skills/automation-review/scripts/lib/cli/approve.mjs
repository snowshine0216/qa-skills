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
//     After recording, the report is re-rendered in place (state kept; the earlier page in versions/), so
//     its Action column shows the approval at once; a failed re-render is exit 1 RENDER_FAILED (approval kept).
//   handoff status --run <dir>
//     Read-only: QUEUE.md in the JSON line.
// Exit 0 ok · 1 usage / validation / state · 2 environment (lock held).
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { API_VERSION } from '../../../../../lib/qa-review/index.mjs'
import { HANDOFF_DIR, appendApprovals, readApprovals } from '../handoff/io.mjs'
import { QUEUE_FILE } from '../handoff/queue.mjs'
import { dataRootOfRun, refreshHandoff } from '../runstate/handoffPhase.mjs'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { renderStored } from '../runstate/renderPhase.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { readCases, readJsonOrNull } from '../runstate/runFiles.mjs'
import { saveRun } from '../runstate/runFolder.mjs'
import { gateApproval } from './approveGate.mjs'
import { caseScope, casesDirFor } from './approveScope.mjs'
import { APPROVE_USAGE, HANDOFF_USAGE, parseApproveArgs, parseHandoffArgs } from './approveArgs.mjs'
import { permissionPatterns } from './handoffStep.mjs'
import { runDefaults } from './runDeps.mjs'

const TARGET_OF = Object.freeze({ diagnose: 'diagnose', jira: 'jira', 'hand-action': 'qa-test' })
const NEEDS = Object.freeze({
  diagnose: 'diagnose needs a hand-confirmed FAIL PRODUCT verdict',
  jira: 'jira needs a hand-confirmed FAIL PRODUCT verdict',
  'hand-action': 'qa-test takes POSSIBLE PROD cases not hand-checked yet',
})

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')
const where = (command, runDir, run) => ({ command, runDir, runId: run.runId, state: run.state })

const openRun = async (command, runArg) => {
  const runDir = resolve(runArg)
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (run?.apiVersion !== 'automation-review/v1') return { error: { exitCode: 1, command, error: 'NOT_A_RUN', message: `no readable automation-review run.json in ${runDir}`, runDir } }
  return { runDir, run }
}

/** Pure: the Approval records for the approved case (and its cluster siblings with --cluster). */
export const approvalRecords = ({ cases, kase, args, approvedAt }) => {
  const covered = args.cluster ? cases.filter((c) => c.cluster === kase.cluster).map((c) => c.caseId).toSorted() : [kase.caseId]
  return covered.map((caseId) => ({
    apiVersion: API_VERSION, kind: 'Approval', caseId, for: args.for, note: args.note, approvedAt, by: 'owner',
    ...(args.cluster ? { cluster: kase.cluster } : {}),
  }))
}

const packetLines = (entries, ids) => entries
  .filter((e) => ids.includes(e.caseIds[0]))
  .map((e) => ({ target: e.target, caseId: e.caseIds[0], ready: e.ready, waitingFor: e.waitingFor }))

const missingWarnings = (entries, ids, kind) => ids
  .filter((id) => !entries.some((e) => e.caseIds[0] === id && e.target === TARGET_OF[kind]))
  .map((id) => `no ${TARGET_OF[kind]} packet for ${id} yet (${NEEDS[kind]}); the approval is recorded`)

const caseNotInRun = (caseId, run) => ({ exitCode: 1, error: 'CASE_NOT_IN_RUN', message: `${caseId} is not a caseId of run ${run.runId} (hand-action also takes an open call of an earlier run of the profile)` })

const notHandedOff = (run) => ({ exitCode: 1, error: 'NOT_HANDED_OFF', state: run.state, message: `run is at ${run.state}; approve needs a handed-off run (run resume first)` })

const packetReport = (r, ids, kind, scope) => (scope === 'earlier'
  ? { packets: [], notes: [`hand-action approval for an open call of an earlier run: hand on ${r.run.runId} uses it for that TC`] }
  : { packets: packetLines(r.entries, ids), warnings: missingWarnings(r.entries, ids, kind) })

// The re-render after an approval (SPEC-actions F3 "every writer re-renders"); the run keeps its state.
const reRenderAfterApproval = async (ctx, run) => {
  const r = await renderStored(ctx, run, { hand: run.hand ?? null, keepState: true })
  if (!r.renderErrors) return { render: r.render }
  await saveRun(ctx, r.run)
  return { error: { exitCode: 1, error: 'RENDER_FAILED', errors: r.renderErrors } }
}

/** Under the profile lock: re-read run.json, check it again, append, regenerate, save from the re-read run. */
export const approveLocked = (d, ctx, args) => async () => {
  const run = (await readJsonOrNull(join(ctx.runDir, 'run.json'))) ?? ctx.run
  if (run.state !== 'handed-off') return notHandedOff(run)
  const dataRoot = dataRootOfRun(ctx.runDir)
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
  const pack = await permissionPatterns(ctx)
  if (!pack.ok) return pack.body
  const records = approvalRecords({ cases: gate.cases, kase, args, approvedAt: isoNow(d.now) })
  const appended = await appendApprovals(dataRoot, records)
  if (!appended.ok) return { exitCode: 1, error: 'INVALID_APPROVAL', path: appended.path, errors: appended.errors }
  const r = await refreshHandoff({ ...ctx, run }, run, { patterns: pack.patterns })
  if (r.error) return { ...r.error, path: appended.path, approved: records.map((a) => a.caseId) }
  const saved = await saveRun(ctx, r.run)
  const ids = records.map((a) => a.caseId)
  const rendered = await reRenderAfterApproval(ctx, saved)
  if (rendered.error) return { ...rendered.error, state: saved.state, approved: ids, path: appended.path }
  const { packets, warnings = [], notes } = packetReport(r, ids, args.for, scope)
  return {
    exitCode: 0, state: saved.state, approved: ids, for: args.for, ...(args.cluster ? { cluster: kase.cluster } : {}), path: appended.path,
    ...(gate.skipped.length > 0 ? { skipped: gate.skipped } : {}),
    packets, handoff: r.report, render: rendered.render, ...(notes ? { notes } : {}), ...(warnings.length > 0 ? { warnings } : {}),
  }
}

export const approveCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseApproveArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'approve', error: 'USAGE', errors: parsed.errors, usage: APPROVE_USAGE }
  const opened = await openRun('approve', parsed.args.run)
  if (opened.error) return opened.error
  const { runDir, run } = opened
  const at = where('approve', runDir, run)
  if (run.state !== 'handed-off') return { ...at, ...notHandedOff(run) }
  if (caseScope(parsed.args.case, run, parsed.args.for) === null) return { ...at, ...caseNotInRun(parsed.args.case, run) }
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, ...at, error: loaded.error, errors: loaded.errors }
  const ctx = {
    runDir, run, profile: loaded.profile, clock: d.now, deps: d, afterStateSaved: d.afterStateSaved,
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

export const handoffCommand = async (argv) => {
  const parsed = parseHandoffArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'handoff', error: 'USAGE', errors: parsed.errors, usage: HANDOFF_USAGE }
  const opened = await openRun('handoff status', parsed.args.run)
  if (opened.error) return opened.error
  const at = where('handoff status', opened.runDir, opened.run)
  const queuePath = join(opened.runDir, HANDOFF_DIR, QUEUE_FILE)
  const queue = await readQueue(queuePath)
  if (queue === null) return { exitCode: 1, ...at, error: 'NO_QUEUE', message: `no ${HANDOFF_DIR}/${QUEUE_FILE} yet: the run hands off at the end of run/resume` }
  return { exitCode: 0, ...at, queuePath, queue, handoff: opened.run.handoff ?? null }
}
