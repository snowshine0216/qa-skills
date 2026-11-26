// `run.sh fix-resume --run <dir> --case <caseId> [--finalize]` (SPEC-actions F5 as amended 2026-11-21): the CLI half
// of a fix started by `run.sh fix`, after the orchestrator dispatched handoff/fix/<slug>/manifest.json.
//   no start stamp (fix not run)        exit 1 NOT_STARTED
//   an ending already recorded since    reported again (noop), nothing re-run
//   work/fix_plan.json written since    finishFix (fix/chainIo.mjs, as after session D): validate → candidate →
//                                       local-run → publish, then fix-record (result file, outcome, report re-rendered)
//   no plan                             exit 1 OUTPUTS_MISSING (dispatch first); with --finalize recorded failed
//                                       ("session ended without a result (no fix output)")
// After a recorded ending the publish copy is refreshed under the profile lock (runstate/publishPhase.mjs).
// A run ending (finish or settle) stamps the end of the automation-review-fix window `fix` started (fix/stampsIo.mjs,
// D5), also when it throws; a refusal or a noop is not stamped.
// Output: status draft-pr (+ pr) | proposal-only | failed, with the reason. Exit 0 an ending is recorded · 1 usage,
// refusal, OUTPUTS_MISSING or a chain that left no result · 2 environment (LOCK_HELD, PUBLISH_FAILED).
import { dirname, join } from 'node:path'
import { fixDirOf } from '../../../../../lib/qa-review/fixLayout.mjs'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { resultPath } from '../actions/inputsIo.mjs'
import { readResult } from '../actions/resultsIo.mjs'
import { finishFix, settleFix } from '../fix/chainIo.mjs'
import { fixPlanPath } from '../fix/manifest.mjs'
import { planSince, readFixSession } from '../fix/sessionIo.mjs'
import { stampFixEndAfter } from '../fix/stampsIo.mjs'
import { withMetrics } from '../metrics/endStep.mjs'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { publishBody, publishRun } from '../runstate/publishPhase.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { saveRun } from '../runstate/runFolder.mjs'
import { withWarnings } from '../runstate/stamps.mjs'
import { sessionCaseError } from './actionCase.mjs'
import { openRun } from './approve.mjs'
import { FIX_RESUME_USAGE, parseFixResumeArgs } from './fixArgs.mjs'
import { runDefaults, withHome } from './runDeps.mjs'

export const NO_FIX_OUTPUT = 'session ended without a result (no fix output)'

const refused = (error, message, extra = {}) => ({ exitCode: 1, error, message, ...extra })

const resultBody = (caseId, result) => ({
  status: result.status, ...(result.status === 'draft-pr' && result.ref ? { pr: result.ref } : {}),
  ...(result.reason ? { reason: result.reason } : {}), resultPath: resultPath('fix', caseId),
})

const ownResult = async (runDir, caseId, since) => {
  const result = await readResult(runDir, 'fix', caseId)
  return result?.at != null && String(result.at) >= since ? result : null
}

// The publish copy of the re-rendered report, under the profile lock (as hand-resume publishes after its render).
const publishLocked = async (d, { runDir, run }) => {
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, body: { publishError: loaded.errors.join('; ') } }
  const ctx = { runDir, profile: withHome(loaded.profile, d.home), env: d.env, home: d.home, clock: d.now, afterStateSaved: d.afterStateSaved }
  const locked = await withProfileLock(dirname(runDir), run.profile, async () => {
    const p = await publishRun(ctx, (await readJsonOrNull(join(runDir, 'run.json'))) ?? run)
    await saveRun(ctx, p.run)
    return publishBody(p)
  })
  if (locked.held) return { exitCode: 2, body: { error: 'LOCK_HELD', message: `profile ${run.profile} is locked by another run; the publish copy is not refreshed`, holder: locked.holder } }
  const { exitCode = 0, ...body } = locked.value
  return { exitCode, body }
}

const runEnding = async (d, opened, caseId, { planned, since }) => {
  const ctx = { dataRoot: opened.dataRoot, env: d.env, deps: d }
  const out = planned ? await finishFix(ctx, caseId, { sessionExit: '0', since }) : await settleFix(ctx, caseId, { since, reason: NO_FIX_OUTPUT })
  const result = await ownResult(opened.runDir, caseId, since)
  if (!result) return { exitCode: 1, error: 'NO_RESULT', message: `the fix chain left no result for ${caseId}`, status: out.status }
  const published = await publishLocked(d, opened)
  const exitCode = Math.max(planned ? out.exitCode : 0, published.exitCode)
  return { exitCode, ...resultBody(caseId, result), ...(out.recorded?.render ? { render: out.recorded.render } : {}), ...published.body }
}

const resumeCase = async (d, opened, args) => {
  const caseId = args.case
  if (runIdOfCaseId(caseId) !== opened.run.runId) return refused('CASE_NOT_IN_RUN', `${caseId} is not a caseId of run ${opened.run.runId}`)
  const sessionCase = sessionCaseError(d.env, caseId)
  if (sessionCase) return sessionCase
  const fixDir = fixDirOf(opened.runDir, caseId)
  const session = await readFixSession(fixDir, caseId)
  if (!session) return refused('NOT_STARTED', `no run.sh fix for ${caseId} in ${opened.runDir}: run run.sh fix first`)
  const earlier = await ownResult(opened.runDir, caseId, session.startedAt)
  if (earlier) return { exitCode: 0, noop: true, ...resultBody(caseId, earlier) }
  const planned = await planSince(fixPlanPath(fixDir), session.startedAt)
  if (!planned && !args.finalize) {
    return refused('OUTPUTS_MISSING', `no work/fix_plan.json written since run.sh fix (${session.startedAt}): dispatch the manifest first, or close with --finalize`, { manifest: session.manifest })
  }
  const { value, warnings } = await stampFixEndAfter(d.stampIo, opened.dataRoot, caseId, () => runEnding(d, opened, caseId, { planned, since: session.startedAt }))
  return withMetrics({ runDir: opened.runDir, dataRoot: opened.dataRoot, env: d.env, now: d.now }, withWarnings(value, warnings))
}

export const fixResumeCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseFixResumeArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'fix-resume', error: 'USAGE', errors: parsed.errors, usage: FIX_RESUME_USAGE }
  const opened = await openRun('fix-resume', parsed.args.run, d.env)
  if (opened.error) return opened.error
  const at = { command: 'fix-resume', runDir: opened.runDir, runId: opened.run.runId, state: opened.run.state, caseId: parsed.args.case }
  return { ...at, ...(await resumeCase(d, opened, parsed.args)) }
}
