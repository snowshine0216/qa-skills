// `resume --run <dir>` (SPEC-review-run, SPEC-judgment). Takes the profile lock, then from
//   awaiting-judgment / awaiting-repair: validate the judge outputs → the one repair round
//     (SPAWN_MANIFEST + RESUME, exit 0) or guard + assemble → judged → render
//   judged: render (a run stopped between the two)
//   rendered: a no-op, exit 0 (idempotent)
//   any other state: exit 1 with the state named.
// Outputs not dispatched at all → exit 1 OUTPUTS_MISSING, nothing changed.
// --finalize (awaiting-repair; what the scheduler calls when a session ends mid-repair): every
// repair request still missing or invalid gets G4, then judged → render. Refused in
// awaiting-judgment (the first dispatch has not happened). Until synthesis
// lands (T13), judged → rendered directly with empty pattern notes.
// Exit 0 ok · 1 usage / state / run files · 2 environment (lock held).
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { resumeCommand as resumeLine } from '../judgment/manifest.mjs'
import { loadProfile, PROFILES_DIR } from '../runstate/loadProfile.mjs'
import { withProfileLock } from '../runstate/lock.mjs'
import { expandHome } from '../runstate/profile.mjs'
import { renderStored } from '../runstate/renderPhase.mjs'
import { resumeJudgment } from '../runstate/resumePhase.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { writeJsonAtomic } from '../runstate/runFolder.mjs'
import { parseResumeArgs, RESUME_USAGE } from './args.mjs'

const JUDGING = Object.freeze(['awaiting-judgment', 'awaiting-repair'])
const RESUMABLE = Object.freeze([...JUDGING, 'judged'])

const defaults = (deps) => ({ env: process.env, now: () => new Date(), home: homedir(), profilesDir: PROFILES_DIR, ...deps })

const readRun = (runDir) => readJsonOrNull(join(runDir, 'run.json'))
const save = async (runDir, run) => { await writeJsonAtomic(join(runDir, 'run.json'), run); return run }
const where = (runDir, run) => ({ command: 'resume', runDir, runId: run.runId, state: run.state })

const noop = (runDir, run) => ({ exitCode: 0, ...where(runDir, run), noop: true, message: 'run already rendered; nothing to do' })

const render = async (ctx, run, judgment) => {
  const r = await renderStored(ctx, run)
  const saved = await save(ctx.runDir, r.run)
  if (r.renderErrors) return { exitCode: 1, error: 'RENDER_FAILED', errors: r.renderErrors, ...where(ctx.runDir, saved) }
  return { exitCode: 0, ...where(ctx.runDir, saved), judgment: judgment ?? saved.judgment?.stats ?? null, render: r.render }
}

const judging = async (ctx, run) => {
  const r = await resumeJudgment(ctx, run)
  if (r.kind === 'error') return { exitCode: 1, error: r.error, ...(r.message ? { message: r.message } : {}), ...(r.errors ? { errors: r.errors } : {}), ...where(ctx.runDir, run) }
  if (r.kind === 'outputs-missing') {
    return { exitCode: 1, error: 'OUTPUTS_MISSING', message: r.message, ...where(ctx.runDir, run), requests: r.requests, missing: r.missing, manifest: r.manifest }
  }
  const saved = await save(ctx.runDir, r.run)
  if (r.kind === 'repair') return { exitCode: 0, ...where(ctx.runDir, saved), repair: r.repair, spawnManifest: r.spawnManifest, resume: resumeLine(ctx.runDir) }
  return render(ctx, saved, r.stats)
}

const finalizeRefused = (runDir, run) => ({
  exitCode: 1, error: 'FINALIZE_NOT_ALLOWED', ...where(runDir, run),
  message: 'resume --finalize closes an unfinished repair round (state awaiting-repair); this run is at awaiting-judgment: the first dispatch has not happened. Dispatch judgment/manifest.json, then run resume.',
})

const resumeLocked = (d, runDir, profile, finalize) => async () => {
  const run = await readRun(runDir)
  const ctx = { runDir, profile, clock: d.now, qe: d.env.AUTOMATION_REVIEW_QE || undefined, renderRun: d.renderRun, finalize }
  if (run.state === 'rendered') return noop(runDir, run)
  if (finalize && run.state === 'awaiting-judgment') return finalizeRefused(runDir, run)
  if (JUDGING.includes(run.state)) return judging(ctx, run)
  if (run.state === 'judged') return render(ctx, run)
  return notResumable(runDir, run)
}

const notResumable = (runDir, run) => ({
  exitCode: 1, error: 'NOT_RESUMABLE', ...where(runDir, run),
  message: `run is at ${run.state}; resume continues a run from awaiting-judgment, awaiting-repair or judged (a rendered run is a no-op)`,
})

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
