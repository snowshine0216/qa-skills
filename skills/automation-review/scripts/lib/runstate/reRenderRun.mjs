// Re-render one run folder in place and refresh its publish copy (inPlaceRender.mjs reRenderPublished; skipped when a
// later run folder of the same date owns the copy, #1265/#1266), for a verb
// that recorded something about a call of that run: `outcome add` (the reported call's run) and `hand-resume` (the
// earlier runs whose calls its hand check settled, #1265). I/O edge; the caller holds the profile lock.
// Only a handed-off, awaiting-hand or re-rendered run is re-rendered (state, run.json and hand/ kept); any other
// state (or no run.json) is { skipped } with the reason. Any throw (the profile, a stored file, the render) is
// RENDER_FAILED.
import { basename, join } from 'node:path'
import { reRenderPublished } from './inPlaceRender.mjs'
import { readJsonOrNull } from './runFiles.mjs'

export const RENDER_STATES = Object.freeze(['handed-off', 'awaiting-hand', 're-rendered'])

const renderFailed = (errors) => ({ error: { exitCode: 1, error: 'RENDER_FAILED', errors } })

const unsafe = async (base, runDir) => {
  const run = await readJsonOrNull(join(runDir, 'run.json'))
  if (!RENDER_STATES.includes(run?.state)) return { skipped: `run ${run?.runId ?? basename(runDir)} is ${run?.state ?? 'missing'}: report not re-rendered` }
  const loaded = await base.profileOf(run.profile)
  if (!loaded.ok) return renderFailed(loaded.errors ?? [loaded.error])
  const { profileOf, ...fields } = base
  return reRenderPublished({ ...fields, runDir, run, profile: loaded.profile }, run, false)
}

/**
 * @param {{ dataRoot, clock, env, home, qe?, renderRun?, profileOf: (id) => Promise<{ ok, profile?, errors?, error? }> }} base
 * @returns {Promise<{ render, publish, publishFailed? } | { skipped: string } | { error }>}
 */
export const reRenderRunAt = (base, runDir) => unsafe(base, runDir).catch((error) => renderFailed([error.message]))
