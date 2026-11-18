// `resume --run <dir> [--finalize]` (SPEC-review-run, SPEC-judgment). Takes the profile lock, then
// (steps in resumeSteps.mjs):
//   awaiting-judgment / awaiting-repair: validate the judge outputs → the one repair round
//     (SPAWN_MANIFEST + RESUME, exit 0) or guard + assemble → judged → synthesis
//   judged: write the synth input + manifest → awaiting-synthesis (SPAWN_MANIFEST + RESUME, exit 0)
//   awaiting-synthesis: read the synth output → synthesized (a missing or invalid output renders
//     "Pattern notes unavailable (…)"; synthesis never blocks) → render → publish
//   synthesized: render → publish (a run stopped between the two)
//   rendered: a no-op, exit 0 (idempotent)
//   any other state: exit 1 with the state named.
// Judge outputs not dispatched at all → exit 1 OUTPUTS_MISSING, nothing changed.
// --finalize (what the scheduler calls when a session ends): in awaiting-repair every repair
// request still missing or invalid gets G4, then judged → synthesis closed without dispatch
// (fallback) → render. In awaiting-synthesis the same as plain resume. Refused in
// awaiting-judgment (the first dispatch has not happened).
// Exit 0 ok · 1 usage / state / run files · 2 environment (lock held, publish checksum mismatch).
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { loadProfile, PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { expandHome } from '../runstate/profile.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { parseResumeArgs, RESUME_USAGE } from './args.mjs'
import { judging, render, synthesize, synthesized, where } from './resumeSteps.mjs'

const STEPS = Object.freeze({
  'awaiting-judgment': judging,
  'awaiting-repair': judging,
  judged: (ctx, run) => synthesize(ctx, run),
  'awaiting-synthesis': (ctx, run) => synthesized(ctx, run),
  synthesized: (ctx, run) => render(ctx, run),
})
const RESUMABLE = Object.freeze(Object.keys(STEPS))

const defaults = (deps) => ({ env: process.env, now: () => new Date(), home: homedir(), profilesDir: PROFILES_DIR, ...deps })

const readRun = (runDir) => readJsonOrNull(join(runDir, 'run.json'))

const noop = (runDir, run) => ({ exitCode: 0, ...where(runDir, run), noop: true, message: 'run already rendered; nothing to do' })

const finalizeRefused = (runDir, run) => ({
  exitCode: 1, error: 'FINALIZE_NOT_ALLOWED', ...where(runDir, run),
  message: 'resume --finalize closes an unfinished round (awaiting-repair or awaiting-synthesis); this run is at awaiting-judgment: the first dispatch has not happened. Dispatch judgment/manifest.json, then run resume.',
})

const notResumable = (runDir, run) => ({
  exitCode: 1, error: 'NOT_RESUMABLE', ...where(runDir, run),
  message: `run is at ${run.state}; resume continues a run from awaiting-judgment, awaiting-repair, judged, awaiting-synthesis or synthesized (a rendered run is a no-op)`,
})

const resumeLocked = (d, runDir, profile, finalize) => async () => {
  const run = await readRun(runDir)
  const ctx = {
    runDir, profile, clock: d.now, env: d.env, home: d.home, qe: d.env.AUTOMATION_REVIEW_QE || undefined,
    renderRun: d.renderRun, synthAgentPath: d.synthAgentPath, finalize,
  }
  if (run.state === 'rendered') return noop(runDir, run)
  if (finalize && run.state === 'awaiting-judgment') return finalizeRefused(runDir, run)
  const step = STEPS[run.state]
  return step ? step(ctx, run) : notResumable(runDir, run)
}

const withHome = (profile, home) => ({ ...profile, testRepo: { ...profile.testRepo, path: expandHome(profile.testRepo.path, home) } })

export const resumeCommand = async (argv, deps = {}) => {
  const d = defaults(deps)
  const parsed = parseResumeArgs(argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: RESUME_USAGE }
  const runDir = resolve(parsed.args.run)
  const run = await readRun(runDir)
  if (run?.apiVersion !== 'automation-review/v1') return { exitCode: 1, error: 'NOT_A_RUN', message: `no readable automation-review run.json in ${runDir}`, runDir }
  if (run.state === 'rendered') return noop(runDir, run)
  if (!RESUMABLE.includes(run.state)) return notResumable(runDir, run)
  if (parsed.args.finalize && run.state === 'awaiting-judgment') return finalizeRefused(runDir, run)
  const loaded = await loadProfile(run.profile, d.profilesDir)
  if (!loaded.ok) return { exitCode: 1, error: loaded.error, errors: loaded.errors, ...where(runDir, run) }
  const locked = await withProfileLock(dirname(runDir), run.profile, resumeLocked(d, runDir, withHome(loaded.profile, d.home), parsed.args.finalize))
  if (locked.held) return { exitCode: 2, error: 'LOCK_HELD', message: `profile ${run.profile} is locked by another run`, holder: locked.holder, ...where(runDir, run) }
  return locked.value
}
