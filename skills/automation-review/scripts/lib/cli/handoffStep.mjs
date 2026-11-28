// The end of every run: publish the freshly rendered page (runstate/publishPhase.mjs), then hand
// off (runstate/handoffPhase.mjs: rendered → handed-off). Shared by `run` and `resume` after a
// render. A failed copy stops at rendered (exit 2); `resume` of a run stopped at rendered
// (resumeRendered) publishes again only when the run has no copy yet or the last one failed.
// The permission patterns come from the run's loaded rule pack, else from the pack file.
// Each state is saved to run.json before the command line is built.
import { handoffPhase } from '../runstate/handoffPhase.mjs'
import { publishBody, publishRun } from '../runstate/publishPhase.mjs'
import { saveRun } from '../runstate/runFolder.mjs'
import { readPack, runDefaults } from './runDeps.mjs'

/** The rule pack's handoff.permissionPatterns: { ok, patterns } | { ok: false, body } */
export const permissionPatterns = async (ctx) => {
  if (ctx.rules?.pack) return { ok: true, patterns: ctx.rules.pack.handoff?.permissionPatterns }
  const packPath = ctx.deps?.packPath ?? runDefaults().packPath
  const pack = await readPack(packPath, ctx.profile.adapter)
  if (!pack.ok) return { ok: false, body: { exitCode: 1, error: 'INVALID_PACK', errors: pack.errors } }
  return { ok: true, patterns: pack.pack.handoff?.permissionPatterns }
}

const needsPublish = (run) => !run.publish || run.publish.action === 'failed'

/** rendered → handed-off (the permission patterns first); { run, body }. */
export const handOff = async (ctx, run) => {
  const pack = await permissionPatterns(ctx)
  if (!pack.ok) return { run, body: pack.body }
  const h = await handoffPhase(ctx, run, { patterns: pack.patterns })
  const saved = await saveRun(ctx, h.run)
  return { run: saved, body: h.error ? { ...h.error } : { handoff: h.report } }
}

/**
 * @param {{ runDir, profile, env, home, clock, rules?, deps?, afterStateSaved? }} ctx
 * @returns {Promise<{ run, body }>} body = the publish and handoff fields of the command line
 */
export const publishAndHandOff = async (ctx, run) => {
  const p = await publishRun(ctx, run)
  const published = await saveRun(ctx, p.run)
  if (p.failed) return { run: published, body: publishBody(p) }
  const h = await handOff(ctx, published)
  return { run: h.run, body: { ...publishBody(p), ...h.body } }
}

/** A run stopped at rendered: verify its canonical report when missing or failed, then hand off. */
export const resumeRendered = (ctx, run) => (needsPublish(run) ? publishAndHandOff(ctx, run) : handOff(ctx, run))
