// Render phase: decided-by-rules → rendered (the skip-judgment edge: --no-judge or nothing
// pending, see state.mjs; no synthesis, so the pattern notes show a dash), or synthesized →
// rendered from resume (renderStored, with run.json's synthesis: notes + headline, or the
// "unavailable" fallback). Pure render, then the write edge. A failed self-check or summary
// validation writes nothing, records the errors in run.json and leaves the state.
import { renderRun as defaultRenderRun } from '../render/renderRun.mjs'
import { writeRendered } from '../render/write.mjs'
import { readEvidenceImages } from '../render/evidenceImages.mjs'
import { join } from 'node:path'
import { readCases, readJson, readJsonOrNull } from './runFiles.mjs'
import { addErrors, addPhase, transition } from './state.mjs'
import { storedSynthesis } from './synthPhase.mjs'
import { phaseTracer } from './measure.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

const renderReport = (out, written, runDir) => ({
  action: written.action,
  previous: written.previous,
  cards: out.cards.length,
  counts: out.summary.counts,
  quality: out.summary.quality,
  reportPath: join(runDir, 'report.html'),
  reportBytes: written.bytes,
  sha256: written.sha256,
})

/**
 * @param {{ profile, runDir, clock, qe?, renderRun? }} ctx
 * @returns {Promise<{ run, render } | { run, renderErrors: string[] }>}
 */
export const renderPhase = async (ctx, run, { snapshots, cases, pending = [], expiredKnown = [], synthesis }) => {
  const trace = phaseTracer(ctx.runDir, run.runId)
  const startedAt = isoNow(ctx.clock)
  trace('render', 'open', startedAt)
  const images = await readEvidenceImages(ctx.runDir, cases)
  const times = { startedAt, endedAt: isoNow(ctx.clock) }
  const out = (ctx.renderRun ?? defaultRenderRun)({ profile: ctx.profile, run, snapshots, cases, pending, expiredKnown, qe: ctx.qe, times, images, synthesis })
  if (!out.ok) {
    trace('render', 'fail', isoNow(ctx.clock), out.errors[0])
    return { run: addErrors(run, out.errors.map((e) => `render: ${e}`)), renderErrors: out.errors }
  }
  const written = await writeRendered(ctx.runDir, { html: out.html, summary: out.summary })
  trace('render', 'close', times.endedAt)
  const next = transition(addPhase(run, { name: 'render', ...times }), 'rendered', isoNow(ctx.clock))
  if (!next.ok) throw new Error(next.error)
  return { run: next.run, render: renderReport(out, written, ctx.runDir) }
}

/**
 * Render a run from its stored files (resume after synthesis): snapshot.json, every case file,
 * rules.json (expired known entries), run.json synthesis. Every judged case carries its decision,
 * so nothing is pending.
 * @param {{ profile, runDir, clock, qe?, renderRun? }} ctx
 */
export const renderStored = async (ctx, run) => {
  const [snapshots, cases, rules] = await Promise.all([
    readJson(join(ctx.runDir, 'snapshot.json')), readCases(ctx.runDir), readJsonOrNull(join(ctx.runDir, 'rules.json')),
  ])
  return renderPhase(ctx, run, { snapshots, cases, pending: [], expiredKnown: rules?.known?.expired ?? [], synthesis: storedSynthesis(run) })
}
