// `run.sh file --run <dir> --case <caseId>` (SPEC-actions F4 "session C, approve then file"): the
// deterministic verb session C runs once per ready case, after its agent wrote handoff/jira/<slug>.ticket.json.
//   Refused, nothing attempted and no result file (exit 1): usage, not a run, a case of another run,
//   handoff.jira without project + issueType (JIRA_NOT_CONFIGURED), an unreadable approvals / outcomes
//   registry, or a ticket state other than approved (NOT_APPROVED: no approval, or already filed / linked,
//   so a case is never commented on twice). Lock held: exit 2.
//   Otherwise, under the profile lock, one attempt (file/attempt.mjs): validate → search → one comment on an
//   open ai-discovered ticket naming the TC (linked) or create + attach (filed), the pending marker
//   handoff/jira/<slug>.attempt.json written right before that write (file/pending.mjs). A marker of the same
//   approval without a newer result (a crash after the write) stops the attempt: UNSETTLED_ATTEMPT, a failed
//   result naming what to check, no Jira call (security L10). Then the jira-linked outcome (settles the
//   case, value.jira = the key, approval = the approvedAt acted on), handoff/jira/<slug>.result.json
//   { status: filed | linked | failed, reason?, at } (a failure: the result file only, no outcome), and the
//   report re-rendered in place (state kept; run.json never written), then its publish copy refreshed
//   (runstate/inPlaceRender.mjs; `publish` { path, sha256, action }; a failed copy is exit 2 PUBLISH_FAILED, the
//   filing kept; when the attempt already failed, its error stands and the copy's is `publishError`). The attempt
//   of an approved case is stamped automation-review-file in the run folder (start before, end after, also on failure;
//   SPEC-verify-areview-cost D5); a stamp failure is a `warnings` entry on the line, never a changed exit code.
// Exit 0 filed / linked · 1 refused, FILE_FAILED (validation), UNSETTLED_ATTEMPT or RENDER_FAILED · 2 JIRA_FAILED,
// PUBLISH_FAILED or LOCK_HELD.
import { dirname, join } from 'node:path'
import { parseRunId, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { resultPath } from '../actions/inputsIo.mjs'
import { readResult } from '../actions/resultsIo.mjs'
import { latestApproval } from '../actions/match.mjs'
import { fileAttempt } from '../file/attempt.mjs'
import { jiraLinkedEvent, sessionRef } from '../file/compose.mjs'
import { secretEnvValues } from '../../../../../lib/tokenFindings.mjs'
import { createJiraIo } from '../file/jiraIo.mjs'
import { readPending, unsettledAttempt, unsettledReason, writePending } from '../file/pending.mjs'
import { handSecretValues } from '../hand/outputs.mjs'
import { jiraConfigured, jiraFieldsOf } from '../handoff/policy.mjs'
import { metricsForSettled } from '../metrics/endStep.mjs'
import { appendOutcomes } from '../outcomes/events.mjs'
import { FILE_SKILL } from '../io/stampIo.mjs'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { reRenderPublished, withPublish } from '../runstate/inPlaceRender.mjs'
import { writeJsonAtomic } from '../runstate/runFolder.mjs'
import { stampAround, withWarnings } from '../runstate/stamps.mjs'
import { indicatedCase, sessionCaseError } from './actionCase.mjs'
import { openRun } from './approve.mjs'
import { FILE_USAGE, parseFileArgs } from './fileArgs.mjs'
import { runDefaults } from './runDeps.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')
const renderFailed = (error) => ({ error: { exitCode: 1, error: 'RENDER_FAILED', errors: [error.message] } })
const refused = (error, message, extra = {}) => ({ exitCode: 1, error, message, ...extra })

const notApproved = (kase) => {
  const { state, reason } = kase.indicators.ticket
  return refused('NOT_APPROVED', `run.sh file needs ticket state approved; ${kase.caseId} is ${state}${reason ? ` (${reason})` : ''}`, { actionState: state })
}

// The case with its action indicators, as the report shows them, or a refusal body.
const gatedCase = async (ctx, run, caseId) => {
  const found = await indicatedCase(ctx, run, caseId)
  if (found.error) return found
  if (found.kase.indicators.ticket.state !== 'approved') return { error: notApproved(found.kase) }
  return { kase: found.kase, approval: latestApproval(found.inputs.approvals, found.kase, 'jira') }
}

const recordOutcome = async (ctx, gated, attempt, observedAt) => {
  if (attempt.status === 'failed') return {}
  const event = jiraLinkedEvent({ ...attempt, kase: gated.kase, approval: gated.approval.approvedAt, observedAt, ref: sessionRef(ctx.env) })
  const appended = await appendOutcomes(ctx.dataRoot, [event]).catch((error) => ({ ok: false, errors: [error.message.split('\n')[0]] }))
  if (appended.ok) await metricsForSettled({ dataRoot: ctx.dataRoot, env: ctx.env, now: ctx.clock }, [gated.kase.caseId])
  return appended.ok ? { url: event.value.url } : { notRecorded: `outcome not recorded (${appended.errors[0]})` }
}

// The result as Jira left it: written BEFORE the outcome is appended (the ticket exists once Jira said so), so a
// failed append still settles the case (reviewer #5); rewritten with the reason when the append failed.
const resultOf = (attempt, reason, at) => ({ status: attempt.status, ...(attempt.key ? { jira: attempt.key } : {}), ...(reason ? { reason } : {}), at })

const reasonOf = (attempt, recorded) => [attempt.reason, recorded.notRecorded].filter(Boolean).join('; ')

const attemptBody = (attempt, recorded) => {
  if (attempt.status === 'failed') {
    const validation = attempt.kind === 'validation'
    return { exitCode: validation ? 1 : 2, error: validation ? 'FILE_FAILED' : 'JIRA_FAILED', status: 'failed', reason: attempt.reason, ...(attempt.errors ? { errors: attempt.errors } : {}) }
  }
  const reason = reasonOf(attempt, recorded)
  return {
    exitCode: recorded.notRecorded ? 1 : 0, ...(recorded.notRecorded ? { error: 'OUTCOME_NOT_RECORDED' } : {}),
    status: attempt.status, jira: attempt.key, url: recorded.url, mode: attempt.mode, commented: attempt.commented, ...(reason ? { reason } : {}),
  }
}

// `--status failed --reason`: the scheduler's record of a session that ended without a result; no Jira call. Also the
// record of an unsettled pending marker (exit 1 UNSETTLED_ATTEMPT).
const recordStatus = async (ctx, run, args, extra = { exitCode: 0 }) => {
  const rel = resultPath('jira', args.case)
  await writeJsonAtomic(join(ctx.runDir, rel), { status: 'failed', reason: args.reason.trim(), at: isoNow(ctx.clock) })
  const body = { ...extra, caseId: args.case, status: 'failed', reason: args.reason.trim(), resultPath: rel, state: run.state }
  const rendered = await reRenderPublished(ctx, run, false).catch(renderFailed)
  return rendered.error ? { ...body, ...rendered.error, exitCode: 1 } : withPublish(body, rendered)
}

// The approved case's attempt: pending marker check, Jira, outcome, result file, re-render.
const attemptCase = async (ctx, run, gated, args) => {
  const pending = await readPending(ctx.runDir, args.case)
  if (unsettledAttempt({ marker: pending, approval: gated.approval, result: await readResult(ctx.runDir, 'jira', args.case) })) {
    const reason = unsettledReason(pending, { project: jiraFieldsOf(ctx.profile).project, tcId: gated.kase.tcId })
    return recordStatus(ctx, run, { ...args, reason }, { exitCode: 1, error: 'UNSETTLED_ATTEMPT' })
  }
  const attempt = await fileAttempt({
    runDir: ctx.runDir, kase: gated.kase, where: { runId: run.runId, reviewDate: parseRunId(run.runId).reviewDate },
    fields: jiraFieldsOf(ctx.profile), jira: ctx.jira, secrets: [...(await handSecretValues(ctx.runDir, [args.case])), ...secretEnvValues(ctx.env)],
    beforeWrite: (info) => writePending(ctx.runDir, args.case, { at: isoNow(ctx.clock), approval: gated.approval.approvedAt, ...info }),
  })
  const at = isoNow(ctx.clock)
  const rel = resultPath('jira', args.case)
  await writeJsonAtomic(join(ctx.runDir, rel), resultOf(attempt, attempt.reason, at))
  const recorded = await recordOutcome(ctx, gated, attempt, at)
  const reason = reasonOf(attempt, recorded)
  if (recorded.notRecorded) await writeJsonAtomic(join(ctx.runDir, rel), resultOf(attempt, reason, at))
  const body = { caseId: args.case, ...attemptBody(attempt, recorded), resultPath: rel, state: run.state }
  const rendered = await reRenderPublished(ctx, run, false).catch(renderFailed)
  return rendered.error ? { ...body, ...rendered.error, exitCode: 1, status: body.status } : withPublish(body, rendered)
}

/** Under the profile lock: gate, then the attempt between automation-review-file stamps (a refusal is not stamped). */
export const fileLocked = (ctx, args) => async () => {
  const run = (await readJsonOrNull(join(ctx.runDir, 'run.json'))) ?? ctx.run
  const gated = await gatedCase(ctx, run, args.case)
  if (gated.error) return gated.error
  if (args.status) return recordStatus(ctx, run, args)
  const stamped = await stampAround(ctx.stampIo, ctx.runDir, FILE_SKILL, () => attemptCase(ctx, run, gated, args))
  return withWarnings(stamped.value, stamped.warnings)
}

export const fileCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseFileArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'file', error: 'USAGE', errors: parsed.errors, usage: FILE_USAGE }
  const opened = await openRun('file', parsed.args.run, d.env)
  if (opened.error) return { command: 'file', ...opened.error }
  const { runDir, run } = opened
  const at = { command: 'file', runDir, runId: run.runId, state: run.state }
  if (runIdOfCaseId(parsed.args.case) !== run.runId) return { ...at, ...refused('CASE_NOT_IN_RUN', `${parsed.args.case} is not a caseId of run ${run.runId}`) }
  const session = sessionCaseError(d.env, parsed.args.case)
  if (session) return { ...at, ...session }
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, ...at, error: loaded.error, errors: loaded.errors }
  if (!jiraConfigured(loaded.profile)) return { ...at, ...refused('JIRA_NOT_CONFIGURED', `profile ${run.profile}: handoff.jira needs project and issueType before anything is filed`) }
  const ctx = {
    runDir, run, profile: loaded.profile, clock: d.now, deps: d, env: d.env, home: d.home, dataRoot: opened.dataRoot,
    qe: d.env?.AUTOMATION_REVIEW_QE || undefined, renderRun: d.renderRun, stampIo: d.stampIo, jira: (d.makeJiraIo ?? ((env) => createJiraIo({ env })))(d.env),
  }
  const locked = await withProfileLock(dirname(runDir), run.profile, fileLocked(ctx, parsed.args))
  if (locked.held) return { exitCode: 2, ...at, error: 'LOCK_HELD', message: `profile ${run.profile} is locked by another run`, holder: locked.holder }
  return { ...at, ...locked.value }
}
