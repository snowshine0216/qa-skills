// The end of a hand check (SPEC-hand-check "Output"), shared by `hand` (nothing to dispatch) and
// `hand-resume`. I/O edge.
//   finishHand  awaiting-hand → hand-done: hand/HAND-REPORT.md, the hand-verdict outcomes
//               (outcomes/events.mjs appendOutcomes, the one writer; an invalid outcomes.jsonl
//               stops with exit 1 and the state stays), run.json `hand` (results, report, events)
//               and the `hand` phase (opened by `hand`, closed here; traced).
//   reRender    hand-done → re-rendered: the page from the stored files with the hand verdicts and
//               scope notices (renderPhase.renderStored; the earlier report.html kept under
//               versions/ by the writer), then the earlier runs whose calls the check settled, each
//               re-rendered in place with its canonical report (earlierRuns.mjs, `rerenderedRuns`; a
//               failure there is a warning, never the exit code), then the re-rendered state saved, the
//               canonical report record, and the session end stamp (automation-review-hand). The earlier runs come
//               BEFORE the state moves to re-rendered (they read only the outcomes finishHand appended;
//               re-rendering is idempotent): a re-rendered run is a hand-resume no-op, so a kill in between
//               leaves the run at hand-done and the next hand-resume redoes both. A failed render stays at
//               hand-done (exit 1).
// The results passed in are already scrubbed of secret values.
import { join } from 'node:path'
import { metricsWarnings } from '../metrics/endStep.mjs'
import { HAND_SKILL } from '../io/stampIo.mjs'
import { appendOutcomes } from '../outcomes/events.mjs'
import { phaseTracer } from '../runstate/measure.mjs'
import { publishBody, publishRun } from '../runstate/publishPhase.mjs'
import { renderStored } from '../runstate/renderPhase.mjs'
import { saveRun, writeTextAtomic } from '../runstate/runFolder.mjs'
import { stampEnd } from '../runstate/stamps.mjs'
import { addPhase, transition, withFields } from '../runstate/state.mjs'
import { reRenderEarlierRuns } from './earlierRuns.mjs'
import { handVerdictEvents } from './events.mjs'
import { HAND_REPORT_FILE, handReportMarkdown } from './report.mjs'
import { blockedResult } from './results.mjs'

export const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const latestWhen = (results, fallback) => results.map((r) => r.when).toSorted().at(-1) ?? fallback

const move = (run, to, fields, at) => {
  const next = transition(withFields(run, fields), to, at)
  if (!next.ok) throw new Error(next.error)
  return next.run
}

/**
 * @param {{ runDir, dataRoot, profile, clock, afterStateSaved? }} ctx
 * @param {{ results: object[] }} input
 * @returns {Promise<{ run } | { error }>}
 */
export const finishHand = async (ctx, run, { results }) => {
  const when = latestWhen(results, run.hand.when)
  const cleared = run.hand.selection?.cleared ?? []
  await writeTextAtomic(join(ctx.runDir, HAND_REPORT_FILE), handReportMarkdown({ title: ctx.profile.title, runId: run.runId, when, results, cleared }))
  const observedAt = isoNow(ctx.clock)
  const appended = await appendOutcomes(ctx.dataRoot, handVerdictEvents(results, { runId: run.runId, observedAt }))
  if (!appended.ok) return { error: { exitCode: 1, error: 'INVALID_OUTCOMES', path: appended.path, errors: appended.errors } }
  phaseTracer(ctx.runDir, run.runId)('hand', 'close', observedAt)
  const hand = { ...run.hand, results, report: HAND_REPORT_FILE, events: { path: appended.path, appended: appended.appended, skipped: appended.skipped }, endedAt: observedAt }
  const withPhase = addPhase(run, { name: 'hand', startedAt: run.hand.startedAt, endedAt: observedAt })
  return { run: await saveRun(ctx, move(withPhase, 'hand-done', { hand }, observedAt)) }
}

/** Move to awaiting-hand (saved) with the run's `hand` record. */
export const awaitHand = (ctx, run, hand) => saveRun(ctx, move(run, 'awaiting-hand', { hand }, isoNow(ctx.clock)))

/**
 * Close a hand check with nothing dispatched (an awaiting-hand run whose hand.manifest is null):
 * the BLOCKED results of run.hand.selection, dated run.hand.when, then the re-render. `hand` uses it
 * at once; hand-resume and hand use it to finish a run that crashed right after awaiting-hand.
 */
export const finishFromSelection = async (ctx, run) => {
  const results = run.hand.selection.blocked.map((entry) => blockedResult(entry, run.hand.when))
  const done = await finishHand(ctx, run, { results })
  return done.error ? { ...done.error, state: run.state } : reRender(ctx, done.run)
}

const handSummary = (run) => ({
  results: run.hand.results.length,
  verdicts: run.hand.results.map((r) => ({ caseId: r.caseId, verdict: r.verdict, inherited: r.siblings.length })),
  report: run.hand.report,
  events: run.hand.events,
})

/**
 * @param {{ runDir, profile, clock, env, home, qe?, renderRun?, stampIo, afterStateSaved? }} ctx
 * @returns {Promise<object>} the command body fields (exitCode, state, render, publish, hand, rerenderedRuns)
 */
export const reRender = async (ctx, run) => {
  const r = await renderStored(ctx, run, { hand: run.hand })
  if (r.renderErrors) {
    const failed = await saveRun(ctx, r.run)
    return { exitCode: 1, error: 'RENDER_FAILED', errors: r.renderErrors, state: failed.state, hand: handSummary(failed) }
  }
  const earlier = await reRenderEarlierRuns(ctx, run)
  const saved = await saveRun(ctx, r.run)
  const p = await publishRun(ctx, saved)
  const published = await saveRun(ctx, p.run)
  const warnings = [...earlier.warnings, ...(await stampEnd(ctx.stampIo, ctx.runDir, HAND_SKILL)), ...(await metricsWarnings({ runDir: ctx.runDir, dataRoot: ctx.dataRoot, env: ctx.env, now: ctx.clock }))]
  return {
    exitCode: 0, state: published.state, hand: handSummary(published), render: r.render, ...publishBody(p),
    rerenderedRuns: earlier.rerenderedRuns, ...(warnings.length > 0 ? { warnings } : {}),
  }
}
