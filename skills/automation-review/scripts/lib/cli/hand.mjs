// Hand check verbs (SPEC-hand-check; the skill's agent dispatch is the orchestrator's):
//   hand --run <dir> [--include-cleared]  a handed-off run → hand/manifest.json + hand/secrets (state
//                                     awaiting-hand; SPAWN_MANIFEST + RESUME), or re-rendered at
//                                     once when nothing can be dispatched (lib/hand/start.mjs);
//                                     --include-cleared also checks earlier calls a CI pass cleared
//                                     whose spec did not change (#1263, ctx.includeCleared)
//   hand-resume --run <dir> [--finalize]  awaiting-hand or hand-done → re-rendered
//                                     (lib/hand/resume.mjs); a re-rendered run is a no-op
// Both take the profile lock (held → exit 2). Under it, `hand` first checks that the run's hand/ folder
// is under the cwd playwright-cli writes in (F1g: exit 1 HAND_ROOT_OUTSIDE_CWD before any secret,
// manifest or stamp; lib/hand/handRoot.mjs). Exit 0 ok (also "stopped for dispatch") · 1 usage /
// state / validation (OUTPUTS_MISSING, RENDER_FAILED, INVALID_*, HAND_ROOT_OUTSIDE_CWD) · 2 environment.
import { dirname, join, resolve } from 'node:path'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { batchInfo, batchManifestFile } from '../hand/batch.mjs'
import { handRootRefusal } from '../hand/handRoot.mjs'
import { resumeHand } from '../hand/resume.mjs'
import { startHand } from '../hand/start.mjs'
import { HAND_RESUME_USAGE, HAND_USAGE, parseHandArgs, parseHandResumeArgs } from './handArgs.mjs'
import { permissionPatterns } from './handoffStep.mjs'
import { runDefaults, withHome } from './runDeps.mjs'
import { openRun } from './approve.mjs'

const where = (command, runDir, run) => ({ command, runDir, runId: run.runId, state: run.state })

// The manifest of the batch awaiting outputs (batch.mjs; hand/manifest.json for batch 1).
const HAND_REFUSED = Object.freeze({
  'awaiting-hand': (runDir, run) => ({ error: 'HAND_PENDING', message: `a hand check is waiting: dispatch ${join(runDir, batchManifestFile(batchInfo(run.hand ?? {}).index))} (one request at a time), then run hand-resume` }),
  'hand-done': () => ({ error: 'HAND_PENDING', message: 'the hand check is recorded but not re-rendered: run hand-resume' }),
})

// An awaiting-hand run with nothing dispatched (hand crashed right after saving it): hand finishes it.
const isUndispatched = (run) => run.state === 'awaiting-hand' && run.hand?.manifest === null

const refusal = (command, runDir, run) => {
  if (command === 'hand') {
    if (run.state === 'handed-off' || isUndispatched(run)) return null
    const known = HAND_REFUSED[run.state]?.(runDir, run)
    return { exitCode: 1, ...(known ?? { error: 'NOT_HANDED_OFF', message: `run is at ${run.state}; hand needs a handed-off run (run resume first; a re-rendered run was hand-checked already)` }) }
  }
  if (run.state === 'awaiting-hand' || run.state === 'hand-done') return null
  if (run.state === 're-rendered') return { exitCode: 0, noop: true, message: 'hand check already recorded and re-rendered; nothing to do' }
  return { exitCode: 1, error: 'NOT_AWAITING_HAND', message: `run is at ${run.state}; hand-resume continues a run at awaiting-hand or hand-done (run hand first)` }
}

/** Under the lock: re-read run.json and repeat the state check before the step (another command may have moved it). */
export const recheckedStep = (command, runDir, step) => async (ctx) => {
  const run = (await readJsonOrNull(join(runDir, 'run.json'))) ?? ctx.run
  const refused = refusal(command, runDir, run)
  if (refused) return { ...refused, state: run.state }
  return step({ ...ctx, run }, run)
}

const contextOf = async (d, { runDir, run, dataRoot }, extra) => {
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { error: { exitCode: 1, error: loaded.error, errors: loaded.errors } }
  const profile = withHome(loaded.profile, d.home)
  return {
    ctx: {
      runDir, run, profile, dataRoot, clock: d.now, env: d.env, home: d.home, qe: d.env.AUTOMATION_REVIEW_QE || undefined,
      renderRun: d.renderRun, stampIo: d.stampIo, afterStateSaved: d.afterStateSaved, deps: d, ...extra,
    },
  }
}

const locked = async (command, d, args, step, extra = {}) => {
  const opened = await openRun(command, args.run, d.env)
  if (opened.error) return opened.error
  const { runDir, run } = opened
  const at = where(command, runDir, run)
  const refused = refusal(command, runDir, run)
  if (refused) return { ...at, ...refused }
  const c = await contextOf(d, opened, extra)
  if (c.error) return { ...at, ...c.error }
  const out = await withProfileLock(dirname(runDir), run.profile, () => recheckedStep(command, runDir, step)(c.ctx))
  if (out.held) return { exitCode: 2, ...at, error: 'LOCK_HELD', message: `profile ${run.profile} is locked by another run`, holder: out.holder }
  return { ...at, ...out.value }
}

const withPatterns = async (ctx, run) => {
  if (isUndispatched(run)) return resumeHand(ctx, run)
  const outside = handRootRefusal({ runDir: ctx.runDir, cwd: ctx.deps.cwd ?? process.cwd() })
  if (outside) return outside
  const pack = await permissionPatterns(ctx)
  return pack.ok ? startHand({ ...ctx, patterns: pack.patterns }, run) : pack.body
}

export const handCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseHandArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'hand', error: 'USAGE', errors: parsed.errors, usage: HAND_USAGE }
  return locked('hand', d, parsed.args, withPatterns, { includeCleared: parsed.args.includeCleared })
}

export const handResumeCli = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseHandResumeArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'hand-resume', error: 'USAGE', errors: parsed.errors, usage: HAND_RESUME_USAGE }
  return locked('hand-resume', d, parsed.args, resumeHand, { finalize: parsed.args.finalize })
}
