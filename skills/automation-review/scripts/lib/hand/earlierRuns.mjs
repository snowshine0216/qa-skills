// The earlier runs a hand check settled calls of (SPEC-hand-check "Output", #1265): after hand-resume rendered the
// current page and before its re-rendered state is saved (finish.mjs reRender, so a kill in between is redone by the
// next hand-resume), each distinct earlier run with a call that got a verdict is re-rendered in place
// and its canonical report verified (runstate/reRenderRun.mjs, the path `outcome add` uses), so its page shows the
// verdict (actions/personVerdict.mjs reads the later run's hand-check outcome). The runs: those of `origin: earlier`
// groups and of every sibling caseId of another run. Only handed-off, awaiting-hand and re-rendered runs; others are
// listed with a note. hand-resume already holds the profile lock (the earlier runs are of the same profile).
// A render or publish failure of an earlier run is a warning; it never fails the current run.
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { reRenderRunAt } from '../runstate/reRenderRun.mjs'

const caseIdsOf = (r) => [...(r.origin === 'earlier' ? [r.caseId] : []), ...r.siblings.map((s) => s.caseId)]

/** Pure: the distinct runIds other than `runId` of the calls the results settled, in first-seen order. */
export const earlierRunIds = (results, runId) => [...new Set(results.flatMap(caseIdsOf).map(runIdOfCaseId))]
  .filter((id) => id && id !== runId)

const entryOf = (runId, out) => {
  if (out.skipped) return { entry: { runId, note: out.skipped }, warnings: [] }
  if (out.error) return { entry: { runId, error: out.error.error, errors: out.error.errors }, warnings: [`earlier run ${runId} not re-rendered: ${out.error.errors.join('; ')}`] }
  const warnings = out.publishFailed ? [`earlier run ${runId}: canonical report not verified: ${out.publishFailed.message}`] : []
  return { entry: { runId, render: out.render, publish: out.publish }, warnings }
}

// The profile's own runs, and those of its history.legacyProfiles (a retired profile has no file: the current
// profile stands in, under the legacy id, so the run is re-rendered in its own folder as that profile's run).
const sameProfile = (ctx) => async (id) => {
  if (id === ctx.profile.id) return { ok: true, profile: ctx.profile }
  const legacy = (ctx.profile.history?.legacyProfiles ?? []).some((l) => l.id === id)
  return legacy ? { ok: true, profile: { ...ctx.profile, id } } : { ok: false, error: `run of profile ${id}, not ${ctx.profile.id}` }
}

/**
 * @param {{ dataRoot, profile, clock, env, home, qe?, renderRun? }} ctx the hand-resume context (lock held)
 * @returns {Promise<{ rerenderedRuns: object[], warnings: string[] }>}
 */
export const reRenderEarlierRuns = async (ctx, run) => {
  const base = { dataRoot: ctx.dataRoot, clock: ctx.clock, env: ctx.env, home: ctx.home, qe: ctx.qe, renderRun: ctx.renderRun, profileOf: sameProfile(ctx) }
  const ids = earlierRunIds(run.hand.results, run.runId)
  const outs = await ids.reduce(async (done, id) => [...(await done), entryOf(id, await reRenderRunAt(base, runFolderOf(ctx.dataRoot, id)))], Promise.resolve([]))
  return { rerenderedRuns: outs.map((o) => o.entry), warnings: outs.flatMap((o) => o.warnings) }
}
