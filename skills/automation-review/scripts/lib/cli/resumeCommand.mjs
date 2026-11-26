// `resume --run <dir> [--finalize]` (SPEC-review-run, SPEC-judgment). Takes the profile lock,
// stamps a session start when this session has no stamp in the run yet, then runs the step for
// the stored state:
//   gathered / extracted / decided-by-rules: continue the run from its stored files
//     (resumeStored.mjs; a crash before the first dispatch) → awaiting-judgment or rendered
//   awaiting-judgment / awaiting-repair: validate the judge outputs → the one repair round
//     (SPAWN_MANIFEST + RESUME, exit 0) or guard + assemble → judged → synthesis
//   judged: write the synth input + manifest → awaiting-synthesis (SPAWN_MANIFEST + RESUME, exit 0)
//   awaiting-synthesis: read the synth output; a missing or invalid first output → its one repair
//     round (SPAWN_MANIFEST + RESUME, exit 0); a repair output not written yet → exit 1
//     OUTPUTS_MISSING (nothing changed); otherwise synthesized (still invalid renders "Pattern notes
//     unavailable (…)") → render → publish
//   synthesized: render → publish → handoff (a run stopped between the two)
//   rendered: publish (when missing or failed) → handoff (a run stopped between; T15)
//   handed-off: a no-op, exit 0 (idempotent)
//   created: exit 1 (gather never finished: start a new run).
// Reaching handed-off stamps the session end. A stamp failure is a warning, never a failure.
// Judge outputs not dispatched at all → exit 1 OUTPUTS_MISSING, nothing changed.
// --finalize (what the scheduler calls when a session ends): in awaiting-repair every repair
// request still missing or invalid gets G4, then judged → synthesis closed without dispatch
// (fallback) → render. In awaiting-synthesis the same as plain resume. Refused in
// awaiting-judgment (the first dispatch has not happened).
// Exit 0 ok · 1 usage / state / run files · 2 environment (lock held, publish checksum mismatch).
import { dirname, join, resolve } from 'node:path'
import { loadProfile } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { addErrors } from '../runstate/state.mjs'
import { withMetricsIfHandedOff } from '../metrics/endStep.mjs'
import { stampEndIfHandedOff, stampStartIfNewSession, withWarnings } from '../runstate/stamps.mjs'
import { parseResumeArgs, RESUME_USAGE } from './args.mjs'
import { runDefaults, withHome } from './runDeps.mjs'
import { handOffStored, judging, render, synthesize, synthesized, where } from './resumeSteps.mjs'
import { resumeStored } from './resumeStored.mjs'
import { openRun } from './approve.mjs'

const stored = (ctx, run) => resumeStored(ctx.deps, ctx, run)

const STEPS = Object.freeze({
  gathered: stored,
  extracted: stored,
  'decided-by-rules': stored,
  'awaiting-judgment': judging,
  'awaiting-repair': judging,
  judged: (ctx, run) => synthesize(ctx, run),
  'awaiting-synthesis': (ctx, run) => synthesized(ctx, run),
  synthesized: (ctx, run) => render(ctx, run),
  rendered: (ctx, run) => handOffStored(ctx, run),
})
const RESUMABLE = Object.freeze(Object.keys(STEPS))

const readRun = (runDir) => readJsonOrNull(join(runDir, 'run.json'))

const noop = (runDir, run) => ({ exitCode: 0, ...where(runDir, run), noop: true, message: 'run already handed off; nothing to do' })

const finalizeRefused = (runDir, run) => ({
  exitCode: 1, error: 'FINALIZE_NOT_ALLOWED', ...where(runDir, run),
  message: 'resume --finalize closes an unfinished round (awaiting-repair or awaiting-synthesis); this run is at awaiting-judgment: the first dispatch has not happened. Dispatch judgment/manifest.json, then run resume.',
})

const notResumable = (runDir, run) => ({
  exitCode: 1, error: 'NOT_RESUMABLE', ...where(runDir, run),
  message: `run is at ${run.state}; resume continues a run from ${RESUMABLE.join(', ')} (a handed-off run is a no-op; a run at created never finished its gather: start a new run)`,
})

const resumeLocked = (d, runDir, profile, finalize, dataRoot) => async () => {
  const run = await readRun(runDir)
  const ctx = {
    runDir, profile, dataRoot, clock: d.now, env: d.env, home: d.home, qe: d.env.AUTOMATION_REVIEW_QE || undefined,
    renderRun: d.renderRun, synthAgentPath: d.synthAgentPath, finalize, afterStateSaved: d.afterStateSaved, deps: d,
  }
  if (run.state === 'handed-off') return noop(runDir, run)
  if (finalize && run.state === 'awaiting-judgment') return finalizeRefused(runDir, run)
  const step = STEPS[run.state]
  if (!step) return notResumable(runDir, run)
  const started = await stampStartIfNewSession(d.stampIo, runDir)
  const body = await step(ctx, started.length > 0 ? addErrors(run, started) : run)
  const stamped = [...started, ...(await stampEndIfHandedOff(d.stampIo, runDir, body))]
  return withMetricsIfHandedOff({ runDir, dataRoot, env: d.env, now: d.now }, withWarnings(body, stamped))
}

export const resumeCommand = async (argv, deps = {}) => {
  const d = runDefaults(deps)
  const parsed = parseResumeArgs(argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: RESUME_USAGE }
  const runDir = resolve(parsed.args.run)
  const run = await readRun(runDir)
  if (run?.apiVersion !== 'automation-review/v1') return { exitCode: 1, error: 'NOT_A_RUN', message: `no readable automation-review run.json in ${runDir}`, runDir }
  const opened = run.dryRun === true ? { dataRoot: join(runDir, '..', '..', '..', '..') } : await openRun('resume', runDir, d.env)
  if (opened.error) return opened.error
  if (run.state === 'handed-off') return noop(runDir, run)
  if (!RESUMABLE.includes(run.state)) return notResumable(runDir, run)
  if (parsed.args.finalize && run.state === 'awaiting-judgment') return finalizeRefused(runDir, run)
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, error: loaded.error, errors: loaded.errors, ...where(runDir, run) }
  const locked = await withProfileLock(dirname(runDir), run.profile, resumeLocked(d, runDir, withHome(loaded.profile, d.home), parsed.args.finalize, opened.dataRoot))
  if (locked.held) return { exitCode: 2, error: 'LOCK_HELD', message: `profile ${run.profile} is locked by another run`, holder: locked.holder, ...where(runDir, run) }
  return locked.value
}
