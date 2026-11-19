// L6 render, pure: input → { ok, html, summary, cards, quality, errors }.
// The self-check and validateRunSummary both gate the result: when either fails,
// `ok` is false, `summary` is null and nothing may be written.
// Shots: the page is measured with label-only shots, then the shot plan is capped so the
// page fits pageCapBytes (default 25 MB; full-size copies dropped first, then thumbs).
import { createHash } from 'node:crypto'
import { validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { buildModel } from './model.mjs'
import { selfCheck } from './selfCheck.mjs'
import { renderPage } from './shell.mjs'
import { PAGE_CAP_BYTES, bareShots, capShots, planShots } from './shotPlan.mjs'
import { buildSummary } from './summaryJson.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

const cappedShots = (model, input) => {
  const plan = planShots(model.cards, { images: input.images ?? {}, spectre: input.run.gather?.spectre ?? [] })
  if (plan.size === 0) return plan
  const baseBytes = Buffer.byteLength(renderPage({ ...model, shots: bareShots(plan) }))
  return capShots(plan, baseBytes, input.pageCapBytes ?? PAGE_CAP_BYTES)
}

/**
 * @param {{ profile, run, snapshots, cases, pending?, qe?, times: { startedAt, endedAt },
 *   images?: Record<string, Buffer>, pageCapBytes?: number }} input images = evidence path → bytes
 */
export const renderRun = (input) => {
  const base = buildModel(input)
  const model = { ...base, shots: cappedShots(base, input) }
  const html = renderPage(model)
  const check = selfCheck({ html, jobs: model.jobs, cards: model.cards, counts: model.counts, cases: model.cases, shots: model.shots })
  const summary = buildSummary({ model, quality: check.quality, times: input.times, sha256: sha256(html) })
  const validation = validateRunSummary(summary)
  const errors = [...check.errors, ...validation.errors.map((e) => `summary: ${e}`)]
  const ok = errors.length === 0
  return { ok, html, summary: ok ? summary : null, cards: model.cards, quality: check.quality, errors }
}
