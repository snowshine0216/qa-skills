// `run.sh fix --run <dir> --case <caseId>` (SPEC-actions F5 as amended 2026-11-21, owner decision: a fix runs from any
// session, any time; scheduled.sh session D is one trigger of the same steps, never the only one):
//   1. the gate fix-record --check uses (fix state approved in an approved-draft profile; refusals exit 1, nothing
//      written: NOT_APPROVED, FIX_MODE_PLAN_ONLY, CASE_NOT_FOUND, CASE_NOT_IN_RUN, SESSION_CASE; LOCK_HELD exit 2);
//   2. prepareFix (fix/chainIo.mjs: qa-wdio-fix-jobs `worktree --mode approved-draft --case`, work/case.public.json);
//      a failed worktree is recorded failed (exit 1 PREPARE_FAILED, no manifest);
//   3. the fix prompt (the rules shared with session D, fix/promptIo.mjs) filled from the case and its newest hand
//      evidence (fix/handEvidenceIo.mjs), the one-request manifest handoff/fix/<slug>/manifest.json (fix/manifest.mjs)
//      and the start stamp (fix/sessionIo.mjs).
// The fix window is stamped automation-review-fix in handoff/fix/<slug>/receipts/ (fix/stampsIo.mjs, D5): start after
// the gate, before the worktree verb; a failed or throwing step 2 or 3 ends it too (fix-resume ends it otherwise).
// It then stops for dispatch: the JSON line, SPAWN_MANIFEST and RESUME (run.sh fix-resume). The agent writes; the
// CLI acts.
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { prepareFix } from '../fix/chainIo.mjs'
import { handPromptVars } from '../fix/handEvidenceIo.mjs'
import { buildFixManifest, fixManifestPath } from '../fix/manifest.mjs'
import { readInteractiveFixTemplate } from '../fix/promptIo.mjs'
import { fixSessionVars } from '../fix/readyPrompt.mjs'
import { writeFixSession } from '../fix/sessionIo.mjs'
import { stampFixStartThen } from '../fix/stampsIo.mjs'
import { writeJsonAtomic } from '../runstate/runFolder.mjs'
import { withWarnings } from '../runstate/stamps.mjs'
import { renderPrompt } from '../schedule/sessionPlan.mjs'
import { openRun } from './approve.mjs'
import { FIX_USAGE, parseFixArgs } from './fixArgs.mjs'
import { fixRecordCommand } from './fixRecord.mjs'
import { readCaseFile } from './knownCase.mjs'
import { runDefaults } from './runDeps.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

/** The filled prompt and its values for the case, or { error }. */
const casePrompt = async ({ dataRoot, run }, caseId, approvedAt) => {
  const found = await readCaseFile(dataRoot, caseId)
  if (!found.ok) return { error: { exitCode: 1, error: found.error, message: found.message } }
  const entry = { caseId, tcId: found.kase.tcId, job: found.kase.job, approvedAt }
  const base = fixSessionVars({ entry, profileId: run.profile, dataRoot, build: found.kase.build?.number })
  const vars = { ...base, HAND_EVIDENCE: (await handPromptVars(dataRoot, caseId, base.RUN_DIR)).HAND_EVIDENCE }
  const prompt = renderPrompt(await readInteractiveFixTemplate(), { PROFILE: run.profile, DATA_ROOT: dataRoot, ...vars })
  return { vars, prompt }
}

const dispatchStop = async (opened, caseId, { startedAt, approvedAt }) => {
  const filled = await casePrompt(opened, caseId, approvedAt)
  if (filled.error) return filled.error
  const fixDir = filled.vars.FIX_DIR
  const manifest = buildFixManifest({ runId: opened.run.runId, runDir: opened.runDir, caseId, fixDir, slug: slug(caseId), task: filled.prompt })
  const spawnManifest = fixManifestPath(fixDir)
  await writeJsonAtomic(spawnManifest, manifest)
  await writeFixSession(fixDir, { caseId, startedAt, manifest: spawnManifest })
  return { exitCode: 0, startedAt, fixDir, worktree: filled.vars.WORKTREE, branch: filled.vars.BRANCH, spawnManifest, resume: manifest.resume }
}

const prepareAndStop = async (d, opened, caseId, approvedAt) => {
  const startedAt = isoNow(d.now)
  const prepared = await prepareFix({ dataRoot: opened.dataRoot, env: d.env, deps: d }, caseId)
  if (prepared.exitCode !== 0) {
    return { exitCode: 1, error: 'PREPARE_FAILED', status: 'failed', reason: prepared.recorded?.reason ?? 'the worktree could not be prepared' }
  }
  return dispatchStop(opened, caseId, { startedAt, approvedAt })
}

export const fixCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseFixArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'fix', error: 'USAGE', errors: parsed.errors, usage: FIX_USAGE }
  const opened = await openRun('fix', parsed.args.run, d.env)
  if (opened.error) return opened.error
  const caseId = parsed.args.case
  const at = { command: 'fix', runDir: opened.runDir, runId: opened.run.runId, state: opened.run.state, caseId }
  const gate = await fixRecordCommand(['--run', opened.runDir, '--case', caseId, '--check'], d)
  if (gate.exitCode !== 0) return { ...gate, ...at }
  const { value, warnings } = await stampFixStartThen(d.stampIo, opened.dataRoot, caseId, () => prepareAndStop(d, opened, caseId, gate.approvedAt))
  return withWarnings({ ...at, ...value }, warnings)
}
