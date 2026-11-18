// L6 render, pure: input → { ok, html, summary, cards, quality, errors }.
// The self-check and validateRunSummary both gate the result: when either fails,
// `ok` is false, `summary` is null and nothing may be written.
import { createHash } from 'node:crypto'
import { validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { buildModel } from './model.mjs'
import { selfCheck } from './selfCheck.mjs'
import { renderPage } from './shell.mjs'
import { buildSummary } from './summaryJson.mjs'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

/** @param {{ profile, run, snapshots, cases, pending?, qe?, times: { startedAt, endedAt } }} input */
export const renderRun = (input) => {
  const model = buildModel(input)
  const html = renderPage(model)
  const check = selfCheck({ html, jobs: model.jobs, cards: model.cards, counts: model.counts, cases: model.cases })
  const summary = buildSummary({ model, quality: check.quality, times: input.times, sha256: sha256(html) })
  const validation = validateRunSummary(summary)
  const errors = [...check.errors, ...validation.errors.map((e) => `summary: ${e}`)]
  const ok = errors.length === 0
  return { ok, html, summary: ok ? summary : null, cards: model.cards, quality: check.quality, errors }
}
