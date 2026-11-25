// "Did <feature> cause <defect>?" cards (SPEC-feature-delivery §5.3, T7). Pure. One card per unanswered
// sampled attribution of the latest sample of each release (delivery-sample rows, delivery/sampleRows.mjs),
// with the method and the attribution reason as drawn. Answers: right / wrong / can't tell, with the
// owner's free text as the correction's reason; the answer is facts.attributionCheck on that row
// (corrections.jsonl), which metrics/delivery/attributionChecked.mjs reads back. Nothing is written to Jira.
// L2: with a tracked list, only tracked releases ask.
import { ATTRIBUTION_CHECK_FIELD, CHECK_ANSWERS, isAnswered, latestSampleRows, sampleReleases } from '../delivery/sampleRows.mjs'

export const ATTRIBUTION_CHECK_KIND = 'attribution-check'

const LABEL = Object.freeze({ right: 'Right', wrong: 'Wrong', 'cant-tell': "Can't tell" })
const METRIC_WORD = Object.freeze({ 'regression.after-delivery': 'R2 regression', 'customer.by-feature': 'customer defect' })

const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const byPair = (a, b) => byKey(a.facts.featureKey, b.facts.featureKey) || byKey(a.facts.defectKey, b.facts.defectKey)
const day = (instant) => String(instant).slice(0, 10)

const card = (row) => {
  const f = row.facts
  return {
    kind: ATTRIBUTION_CHECK_KIND, rowId: row.id, title: `${f.featureKey} → ${f.defectKey}`,
    question: `Did ${f.featureKey} cause ${f.defectKey}?`,
    detail: [METRIC_WORD[f.metric] ?? 'attributed defect', `method ${f.method}: ${f.reason ?? 'no reason recorded'}`, `sample of ${f.release} drawn ${day(f.sampleAt)}`].join(' · '),
    featureKey: f.featureKey, defectKey: f.defectKey, method: f.method, reason: f.reason ?? null, release: f.release, sampleAt: f.sampleAt,
    answers: CHECK_ANSWERS.map((id) => ({ id, label: LABEL[id] })),
  }
}

// tracked: the tracked releases, or null (every release).
export const attributionCheckItems = (rows, tracked = null) => sampleReleases(rows).filter((r) => !Array.isArray(tracked) || tracked.includes(r)).sort(byKey)
  .flatMap((release) => latestSampleRows(rows, release).filter((r) => !isAnswered(r)).sort(byPair).map(card))

export const ATTRIBUTION_CHECK_ANSWERS = Object.freeze({
  [ATTRIBUTION_CHECK_KIND]: Object.fromEntries(CHECK_ANSWERS.map((id) => [id, () => [{ field: ATTRIBUTION_CHECK_FIELD, to: id }]])),
})
