// Re-render a run in place (SPEC-actions F3: every writer re-renders), shared by approve, file, fix-record and
// `outcome add`. I/O edge.
//   reRenderInPlace     the page from the stored files, state kept (renderPhase.renderStored keepState; the earlier
//                       report.html kept under versions/ by the writer). A re-rendered run keeps this run's hand
//                       results, an awaiting-hand run renders as the handed-off page. `save` records a failed render's
//                       errors in run.json (handed-off approve only; past the handoff run.json is never written).
//   reRenderPublished   reRenderInPlace, then the publish copy (runstate/publishPhase.mjs publishRun, as hand-resume
//                       publishes; skipped for --dry-run runs and publish.copy false). run.json is NOT written: the
//                       publish copy is checked against report.sha256 in the run folder, never against run.json's
//                       `publish` record, so the next publish (hand-resume, resume) passes its check without it, and
//                       hand's manifest record stays as hand left it (#1266). A copy that fails (checksum or a throw)
//                       is `publishFailed` (exit 2 PUBLISH_FAILED upstream), the new page kept. The copy of a date is
//                       shared by a run and its same-day reruns: only the newest run folder of (profile, reviewDate)
//                       publishes (runId.mjs newestRunOf); an older one is publish { action: 'skipped', reason } with
//                       its report.html still re-rendered (#1265/#1266).
//   withPublish         pure: a command body with the render and publish fields of a successful re-render.
import { dirname } from 'node:path'
import { laterOwnerReason } from '../render/publishTarget.mjs'
import { publishRun } from './publishPhase.mjs'
import { renderStored } from './renderPhase.mjs'
import { listNames, saveRun } from './runFolder.mjs'
import { newestRunOf } from './runId.mjs'

const handOf = (run) => (run.state === 're-rendered' ? run.hand ?? null : null)

/** @returns {Promise<{ render } | { error }>} */
export const reRenderInPlace = async (ctx, run, save) => {
  const r = await renderStored(ctx, run, { hand: handOf(run), keepState: true })
  if (!r.renderErrors) return { render: r.render }
  if (save) await saveRun(ctx, r.run)
  return { error: { exitCode: 1, error: 'RENDER_FAILED', errors: r.renderErrors } }
}

const thrown = (error) => ({ failed: true, error: error.message, publish: { action: 'failed', error: error.message } })

// The publish copy, or skipped when a later run folder of the same date owns it.
const publishOwned = async (ctx, run) => {
  const reason = laterOwnerReason(run, newestRunOf(run.profile, run.reviewDate, await listNames(dirname(ctx.runDir))))
  return reason ? { failed: false, publish: { action: 'skipped', reason } } : publishRun(ctx, run)
}

/**
 * @param {{ runDir, profile, env, home, clock, dataRoot?, qe?, renderRun? }} ctx
 * @returns {Promise<{ render, publish, publishFailed? } | { error }>}
 */
export const reRenderPublished = async (ctx, run, save) => {
  const rendered = await reRenderInPlace(ctx, run, save)
  if (rendered.error) return rendered
  const p = await publishOwned(ctx, run).catch(thrown)
  const publishFailed = p.failed ? { exitCode: 2, error: 'PUBLISH_FAILED', message: p.error } : null
  return { render: rendered.render, publish: p.publish, ...(publishFailed ? { publishFailed } : {}) }
}

/**
 * Pure. A failed copy is exit 2 PUBLISH_FAILED; when the body already reports its own failure (a Jira or outcome
 * error of `file`), that error and exit code stand and the copy's failure is `publishError`.
 */
export const withPublish = (body, { render, publish, publishFailed }) => {
  const fields = { ...body, render, publish }
  if (!publishFailed) return fields
  return body.error ? { ...fields, publishError: publishFailed.message } : { ...fields, ...publishFailed }
}
