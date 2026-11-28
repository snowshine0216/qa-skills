// The steps `resume` runs from each stored state (resumeCommand.mjs takes the lock and picks one):
//   judging      awaiting-judgment / awaiting-repair → repair round (stop) or judged → synthesize
//   synthesize   judged → awaiting-synthesis: SPAWN_MANIFEST + RESUME (stop); with --finalize the
//                synthesis is closed at once (no dispatch is possible any more)
//   synthesized  awaiting-synthesis → the one synth repair round (SPAWN_MANIFEST + RESUME, stop), a
//                missing repair output (exit 1 OUTPUTS_MISSING, nothing changed), or synthesized
//                (valid notes or the fallback) → render
//   render       synthesized → rendered, then canonical report verification (exit 2 on a checksum mismatch) and the
//                handoff (rendered → handed-off; handoffStep.mjs)
//   handOffStored rendered → handed-off for a run stopped between (canonical report verification first when it
//                is missing or failed)
// Each state is saved to run.json before the next step starts.
import { resumeCommand as resumeLine } from '../judgment/manifest.mjs'
import { publishAndHandOff, resumeRendered } from './handoffStep.mjs'
import { renderStored } from '../runstate/renderPhase.mjs'
import { resumeJudgment } from '../runstate/resumePhase.mjs'
import { prepareSynthPhase, resumeSynthPhase } from '../runstate/synthPhase.mjs'
import { saveRun } from '../runstate/runFolder.mjs'

const save = (ctx, run) => saveRun(ctx, run)
export const where = (runDir, run) => ({ command: 'resume', runDir, runId: run.runId, state: run.state })

/** @param {{ runDir, profile, clock, env, home, qe?, renderRun?, finalize?, afterStateSaved? }} ctx */
export const render = async (ctx, run, extra = {}) => {
  const r = await renderStored(ctx, run)
  const saved = await save(ctx, r.run)
  if (r.renderErrors) return { exitCode: 1, error: 'RENDER_FAILED', errors: r.renderErrors, ...where(ctx.runDir, saved) }
  const h = await publishAndHandOff(ctx, saved)
  const body = { exitCode: 0, ...where(ctx.runDir, h.run), judgment: extra.judgment ?? h.run.judgment?.stats ?? null, ...(extra.synthesis ? { synthesis: extra.synthesis } : {}), render: r.render }
  return { ...body, ...h.body }
}

/** rendered → handed-off: a run stopped between the render and the handoff. */
export const handOffStored = async (ctx, run) => {
  const h = await resumeRendered(ctx, run)
  return { exitCode: 0, ...where(ctx.runDir, h.run), ...h.body }
}

export const synthesized = async (ctx, run, judgment) => {
  const s = await resumeSynthPhase(ctx, run)
  if (s.kind === 'outputs-missing') return { exitCode: 1, error: 'OUTPUTS_MISSING', message: s.message, ...where(ctx.runDir, run), manifest: s.manifest }
  if (s.kind === 'repair') return { exitCode: 0, ...where(ctx.runDir, s.run), synthesis: { repair: s.report }, spawnManifest: s.spawnManifest, resume: s.resume }
  return render(ctx, await save(ctx, s.run), { judgment, synthesis: s.report })
}

export const synthesize = async (ctx, run, judgment) => {
  const s = await prepareSynthPhase(ctx, run)
  const saved = await save(ctx, s.run)
  if (ctx.finalize) return synthesized(ctx, saved, judgment)
  return { exitCode: 0, ...where(ctx.runDir, saved), judgment: judgment ?? saved.judgment?.stats ?? null, synthesis: s.report, spawnManifest: s.spawnManifest, resume: s.resume }
}

export const judging = async (ctx, run) => {
  const r = await resumeJudgment(ctx, run)
  if (r.kind === 'error') return { exitCode: 1, error: r.error, ...(r.message ? { message: r.message } : {}), ...(r.errors ? { errors: r.errors } : {}), ...where(ctx.runDir, run) }
  if (r.kind === 'outputs-missing') {
    return { exitCode: 1, error: 'OUTPUTS_MISSING', message: r.message, ...where(ctx.runDir, run), requests: r.requests, missing: r.missing, manifest: r.manifest }
  }
  const saved = await save(ctx, r.run)
  if (r.kind === 'repair') return { exitCode: 0, ...where(ctx.runDir, saved), repair: r.repair, spawnManifest: r.spawnManifest, resume: resumeLine(ctx.runDir) }
  return synthesize(ctx, saved, r.stats)
}
