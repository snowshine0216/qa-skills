// Render phase: decided-by-rules → rendered (the skip-judgment edge: --no-judge or nothing
// pending, see state.mjs; no synthesis, so the pattern notes show a dash), or synthesized →
// rendered from resume (renderStored, with run.json's synthesis: notes + headline, or the
// "unavailable" fallback), or hand-done → re-rendered after hand-resume (renderStored with the
// hand results: verdicts in the Hand check column, scope notices on top; decisions unchanged).
// Every render reads the action inputs (approvals, outcomes, attempt results, hand REPRO.md paths:
// actions/inputsIo.mjs) so the Action column and cases[].actions follow the run folder state (SPEC-actions F3).
// Pure render, then the write edge. A failed self-check or summary
// validation writes nothing, records the errors in run.json and leaves the state.
import { renderRun as defaultRenderRun } from '../render/renderRun.mjs'
import { writeRendered } from '../render/write.mjs'
import { readEvidenceImages } from '../render/evidenceImages.mjs'
import { handNotices as noticesOf, withHandChecks } from '../render/handCheck.mjs'
import { join, relative } from 'node:path'
import { readActionInputs } from '../actions/inputsIo.mjs'
import { dataRootOfRun } from './handoffPhase.mjs'
import { readCases, readJson, readJsonOrNull } from './runFiles.mjs'
import { addErrors, addPhase, transition } from './state.mjs'
import { storedSynthesis } from './synthPhase.mjs'
import { phaseTracer } from './measure.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const renderReport = (out, written, runDir, warnings) => ({
  action: written.action,
  previous: written.previous,
  cards: out.cards.length,
  counts: out.summary.counts,
  quality: out.summary.quality,
  reportPath: join(runDir, 'report.html'),
  reportBytes: written.bytes,
  sha256: written.sha256,
  ...(warnings.length > 0 ? { warnings } : {}),
})

/**
 * `to: null` re-renders in place (approve, SPEC-actions F3): the state and phases stay as they are.
 * @param {{ profile, runDir, clock, qe?, renderRun?, dataRoot? }} ctx
 * @returns {Promise<{ run, render } | { run, renderErrors: string[] }>}
 */
export const renderPhase = async (ctx, run, { snapshots, cases, pending = [], expiredKnown = [], synthesis, handNotices = [], to = 'rendered' }) => {
  const trace = phaseTracer(ctx.runDir, run.runId)
  const startedAt = isoNow(ctx.clock)
  trace('render', 'open', startedAt)
  const images = await readEvidenceImages(ctx.runDir, cases)
  const dataRoot = ctx.dataRoot ?? dataRootOfRun(ctx.runDir)
  const actionInputs = await readActionInputs({ runDir: ctx.runDir, run, cases, dataRoot })
  const times = { startedAt, endedAt: isoNow(ctx.clock) }
  const runFolder = relative(dataRoot, ctx.runDir)
  const out = (ctx.renderRun ?? defaultRenderRun)({ profile: ctx.profile, run, snapshots, cases, pending, expiredKnown, qe: ctx.qe, times, images, synthesis, handNotices, actionInputs, runFolder })
  if (!out.ok) {
    trace('render', 'fail', isoNow(ctx.clock), out.errors[0])
    return { run: addErrors(run, out.errors.map((e) => `render: ${e}`)), renderErrors: out.errors }
  }
  const written = await writeRendered(ctx.runDir, { html: out.html, summary: out.summary })
  trace('render', 'close', times.endedAt)
  if (to === null) return { run, render: renderReport(out, written, ctx.runDir, actionInputs.warnings) }
  const next = transition(addPhase(run, { name: 'render', ...times }), to, isoNow(ctx.clock))
  if (!next.ok) throw new Error(next.error)
  return { run: next.run, render: renderReport(out, written, ctx.runDir, actionInputs.warnings) }
}

/**
 * Render a run from its stored files (resume after synthesis): snapshot.json, every case file,
 * rules.json (expired known entries), run.json synthesis. Every judged case carries its decision,
 * so nothing is pending. With `hand` (run.json hand: { results }) it is the re-render (→ re-rendered);
 * with `keepState` the state is left as it is (approve's re-render).
 * @param {{ profile, runDir, clock, qe?, renderRun? }} ctx
 */
export const renderStored = async (ctx, run, { hand = null, keepState = false } = {}) => {
  const [snapshots, stored, rules] = await Promise.all([
    readJson(join(ctx.runDir, 'snapshot.json')), readCases(ctx.runDir), readJsonOrNull(join(ctx.runDir, 'rules.json')),
  ])
  const cases = hand ? withHandChecks(stored, hand.results) : stored
  const handFields = { ...(hand ? { handNotices: noticesOf(hand.results), to: 're-rendered' } : {}), ...(keepState ? { to: null } : {}) }
  return renderPhase(ctx, run, { snapshots, cases, pending: [], expiredKnown: rules?.known?.expired ?? [], synthesis: storedSynthesis(run), ...handFields })
}
