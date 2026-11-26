// `run.sh fix-record` (SPEC-actions F5 "session D"), the deterministic verb after a qa-wdio-fix-jobs
// approved-draft attempt. One case of one run, fix.state as the report shows it:
//   --check   read-only: exit 0 only when fix.state is approved in an approved-draft profile (publish asks it
//             before it pushes); FIX_MODE_PLAN_ONLY in a plan-only profile.
//   --pr <url> --plan <fix_plan.json> [--ci-build <url>]: --plan must be the case's own handoff/fix/<slug>/work/fix_plan.json
//             (BAD_PLAN); refused unless fix.state is approved (NOT_APPROVED), the
//             URL is a github.com web-dossier PR (BAD_PR), the plan reads (BAD_PLAN) and `gh pr view` says it is
//             a draft (NOT_DRAFT) of areview/<profile>/<tc> (BAD_BRANCH); gh failing is GH_FAILED (exit 2).
//             Refusals write nothing. Then the fix-opened outcome (settles the case), the result file
//             { status: draft-pr, pr, at } and the report re-rendered in place.
//   --status proposal-only|failed --reason "<words>" [--plan]: the attempt's result file only (with the plan path
//             and its proposals when given; no outcome event), so fix.state shows it; re-rendered.
// Every re-render refreshes the publish copy (runstate/inPlaceRender.mjs reRenderPublished, as approve and file, #1266;
// run.json not written for it); a copy that fails is exit 2 PUBLISH_FAILED with the record kept.
// Exit 0 recorded / check ok · 1 refused or RENDER_FAILED · 2 GH_FAILED, PUBLISH_FAILED or LOCK_HELD.
import { dirname, join, relative, resolve } from 'node:path'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { resultPath } from '../actions/inputsIo.mjs'
import { latestApproval } from '../actions/match.mjs'
import { fixOpenedEvent, fixSessionRef, prUrlErrors } from '../fix/compose.mjs'
import { fixBranchOf, fixDirOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { createGhIo } from '../fix/ghIo.mjs'
import { readPlanFacts } from '../fix/planIo.mjs'
import { fixPolicyOf } from '../handoff/policy.mjs'
import { withMetrics } from '../metrics/endStep.mjs'
import { appendOutcomes } from '../outcomes/events.mjs'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { reRenderPublished, withPublish } from '../runstate/inPlaceRender.mjs'
import { writeJsonAtomic } from '../runstate/runFolder.mjs'
import { indicatedCase, sessionCaseError } from './actionCase.mjs'
import { openRun } from './approve.mjs'
import { FIX_RECORD_USAGE, parseFixRecordArgs } from './fixRecordArgs.mjs'
import { runDefaults } from './runDeps.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')
const refused = (error, message, extra = {}) => ({ exitCode: 1, error, message, ...extra })

const approvedCase = async (ctx, run, args) => {
  const found = await indicatedCase(ctx, run, args.case)
  if (found.error) return found
  const { state, reason } = found.kase.indicators.fix
  if (state !== 'approved') return { error: refused('NOT_APPROVED', `run.sh fix-record needs fix state approved; ${args.case} is ${state}${reason ? ` (${reason})` : ''}`, { actionState: state }) }
  return { kase: found.kase, approval: latestApproval(found.inputs.approvals, found.kase, 'fix') }
}

const check = (ctx, gated) => (fixPolicyOf(ctx.profile).mode === 'approved-draft'
  ? { exitCode: 0, caseId: gated.kase.caseId, fixState: 'approved', approvedAt: gated.approval?.approvedAt ?? null }
  : refused('FIX_MODE_PLAN_ONLY', `profile ${ctx.profile.id} handoff.fix.mode is plan-only: a person runs the fix`))

// The draft PR checked and recorded, or a refusal body (nothing written).
const openedEvent = async (ctx, gated, args, at) => {
  const plan = await readPlanFacts(resolve(args.plan))
  if (plan.error) return { error: refused('BAD_PLAN', plan.error) }
  const view = await ctx.gh.prView(args.pr)
  if (!view.ok) return { error: { exitCode: 2, error: 'GH_FAILED', message: `gh pr view failed (${view.reason})` } }
  if (!view.isDraft) return { error: refused('NOT_DRAFT', `${args.pr} is not a draft; session D opens draft PRs only`) }
  const branch = fixBranchOf(ctx.profile.id, gated.kase.caseKey)
  if (view.headRefName !== branch) return { error: refused('BAD_BRANCH', `${args.pr} is a PR of ${view.headRefName}, not ${branch}`) }
  return { event: fixOpenedEvent({ kase: gated.kase, pr: args.pr, branch, specs: plan.specs, ciBuild: args.ciBuild, proposals: plan.proposals, observedAt: at, ref: fixSessionRef(ctx.env) }) }
}

// The result is written BEFORE the outcome is appended (the draft PR exists): a failed append leaves the case
// settled as draft-pr with "outcome not recorded" (reviewer #5), never approved again.
const recordPr = async (ctx, gated, args, at) => {
  const opened = await openedEvent(ctx, gated, args, at)
  if (opened.error) return opened
  const rel = resultPath('fix', args.case)
  await writeJsonAtomic(join(ctx.runDir, rel), { status: 'draft-pr', pr: args.pr, at })
  const appended = await appendOutcomes(ctx.dataRoot, [opened.event]).catch((error) => ({ ok: false, errors: [error.message.split('\n')[0]] }))
  if (appended.ok) return { result: { status: 'draft-pr', pr: args.pr, at }, body: { status: 'draft-pr', pr: args.pr } }
  const reason = `outcome not recorded (${appended.errors[0]})`
  return { result: { status: 'draft-pr', pr: args.pr, reason, at }, body: { status: 'draft-pr', pr: args.pr, reason }, exitCode: 1, failure: 'OUTCOME_NOT_RECORDED' }
}

const planOf = async (ctx, args) => {
  if (!args.plan) return {}
  const facts = await readPlanFacts(resolve(args.plan))
  return { plan: relative(ctx.runDir, resolve(args.plan)), ...(facts.error ? {} : { proposals: facts.proposals }) }
}

const recordStatus = async (ctx, args, at) => ({
  result: { status: args.status, reason: args.reason.trim(), at, ...(await planOf(ctx, args)) }, body: { status: args.status, reason: args.reason.trim() },
})

/** Under the profile lock: gate, then check / record, result file, re-render. */
export const fixRecordLocked = (ctx, args) => async () => {
  const run = (await readJsonOrNull(join(ctx.runDir, 'run.json'))) ?? ctx.run
  const gated = await approvedCase(ctx, run, args)
  if (gated.error) return gated.error
  if (args.mode === 'check') return check(ctx, gated)
  const at = isoNow(ctx.clock)
  const recorded = args.mode === 'pr' ? await recordPr(ctx, gated, args, at) : await recordStatus(ctx, args, at)
  if (recorded.error) return recorded.error
  const rel = resultPath('fix', args.case)
  await writeJsonAtomic(join(ctx.runDir, rel), recorded.result)
  const body = { exitCode: recorded.exitCode ?? 0, ...(recorded.failure ? { error: recorded.failure } : {}), caseId: args.case, ...recorded.body, resultPath: rel, state: run.state }
  const rendered = await reRenderPublished(ctx, run, false).catch((error) => ({ error: { exitCode: 1, error: 'RENDER_FAILED', errors: [error.message] } }))
  const done = rendered.error ? { ...body, ...rendered.error, exitCode: 1 } : withPublish(body, rendered)
  return withMetrics(ctx, done)
}

export const fixRecordCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseFixRecordArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'fix-record', error: 'USAGE', errors: parsed.errors, usage: FIX_RECORD_USAGE }
  const opened = await openRun('fix-record', parsed.args.run, d.env)
  if (opened.error) return { command: 'fix-record', ...opened.error }
  const { runDir, run } = opened
  const at = { command: 'fix-record', runDir, runId: run.runId, state: run.state }
  if (runIdOfCaseId(parsed.args.case) !== run.runId) return { ...at, ...refused('CASE_NOT_IN_RUN', `${parsed.args.case} is not a caseId of run ${run.runId}`) }
  const session = sessionCaseError(d.env, parsed.args.case)
  if (session) return { ...at, ...session }
  const [badPr] = parsed.args.mode === 'pr' ? prUrlErrors(parsed.args.pr) : []
  if (badPr) return { ...at, ...refused('BAD_PR', badPr) }
  const expectedPlan = join(fixDirOf(runDir, parsed.args.case), 'work', 'fix_plan.json')
  if (parsed.args.plan && resolve(parsed.args.plan) !== expectedPlan) return { ...at, ...refused('BAD_PLAN', `--plan must be the case's own ${expectedPlan}`) }
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, ...at, error: loaded.error, errors: loaded.errors }
  const ctx = {
    runDir, run, profile: loaded.profile, clock: d.now, deps: d, env: d.env, home: d.home, dataRoot: opened.dataRoot,
    qe: d.env?.AUTOMATION_REVIEW_QE || undefined, renderRun: d.renderRun, gh: (d.makeGhIo ?? ((env) => createGhIo({ env })))(d.env),
  }
  const locked = await withProfileLock(dirname(runDir), run.profile, fixRecordLocked(ctx, parsed.args))
  if (locked.held) return { exitCode: 2, ...at, error: 'LOCK_HELD', message: `profile ${run.profile} is locked by another run`, holder: locked.holder }
  return { ...at, ...locked.value }
}
