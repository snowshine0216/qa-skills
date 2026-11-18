// Escape cards for "Needs your input" (SPEC-stage-3 §3). Pure: defect rows marked by settle
// (facts.escapeState) → owner questions, and the answer → corrections. An answer overrides
// facts.escapeState / facts.missedAt on read, so the card drops out at once and a rejected
// candidate never returns (settle still says 'candidate'; the correction wins), nor does a rejected
// one Jira now labels as AI-found (effectiveEscapeState, SPEC-nft-authentic §4.6). Only rows in
// the escape population (metrics/escape.mjs) get a card.
import { effectiveEscapeState, escapeReason, inEscapePopulation, isConfirmed } from '../metrics/escape.mjs'
import { RETRY_ANSWER, RETRY_KIND } from './labelWrite.mjs'

// The step a confirmed escape slipped through; `answer` is the queue answer id. Shared with the
// Jira label write and the UI.
export const ESCAPE_STEPS = Object.freeze([
  { answer: 'missed-plan', missedAt: 'plan', label: 'Missed: not in the plan' },
  { answer: 'missed-run', missedAt: 'run', label: 'Missed: run passed or skipped it' },
  { answer: 'missed-misclassified', missedAt: 'misclassified', label: 'Missed: run misclassified it' },
  { answer: 'missed-filing', missedAt: 'filing', label: 'Missed: found but not filed' },
  { answer: 'out-of-reach', missedAt: 'out-of-reach', label: 'Out of reach' },
].map((s) => Object.freeze(s)))

const NOT_ESCAPE = Object.freeze({ id: 'not-escape', label: 'Not an escape' })
const STEP_ANSWERS = ESCAPE_STEPS.map((s) => ({ id: s.answer, label: s.label }))

const reportedKeys = (rows) =>
  new Set(rows.filter((r) => r.lane === 'run-finding' && r.facts.kind === 'finding').map((r) => r.facts.jiraKey).filter(Boolean))

const keyOf = (r) => r.id.slice('defect:'.length)

const escapeDetail = (r, reported) => [
  `Feature ${r.facts.escapeFeature ?? '—'}`,
  `created ${r.date ?? '—'}`,
  `Regression ${r.facts.regression ?? '—'}`,
  ...(r.facts.escapeCustomer ? ['customer escape'] : []),
  reported.has(keyOf(r)) ? 'the run reported it' : 'no run finding',
].join(' · ')

const escapeCard = (r, reported, card) => ({
  rowId: r.id, title: keyOf(r), detail: escapeDetail(r, reported),
  feature: r.facts.escapeFeature ?? null, customer: Boolean(r.facts.escapeCustomer), ...card,
})

const isCandidate = (r) => effectiveEscapeState(r) === 'candidate'
const needsStep = (r) => isConfirmed(r) && !r.facts.missedAt

// The label write failed (or was held back on a preview root) and Jira does not show it yet.
// Only the latest jira-writes record per key counts; no record → no card.
const latestWrites = (jiraWrites) => new Map(jiraWrites.map((w) => [w.key, w]))
const failedWrite = (r, latest) => isConfirmed(r) && r.facts.escapeLabelInJira !== true && latest.get(keyOf(r))?.ok === false
const writeWords = (code) => (code === 'PREVIEW_ROOT' ? 'not written (preview)' : `last write failed (${code})`)

const retryCard = (r, reported, write) => escapeCard(r, reported, {
  kind: RETRY_KIND, question: 'The ai-missed label is not in Jira yet.', answers: [{ id: RETRY_ANSWER, label: 'Retry' }],
  detail: `${escapeDetail(r, reported)} · ${writeWords(write.code)}`,
})

// Once a signed codebook exists: each confirmed escape with no code, or a retired one.
export const CODE_KIND = 'escape-code'
const hasCurrentCode = (codebook, r) => codebook.codes.some((c) => c.code === r.facts.escapeCode)
const needsCode = (codebook) => (r) => isConfirmed(r) && !hasCurrentCode(codebook, r)
const codeDetail = (r, reported) => [
  escapeDetail(r, reported), `missed at ${r.facts.missedAt ?? 'not given'}`, ...(escapeReason(r) ? [`reason: ${escapeReason(r)}`] : []),
].join(' · ')

const codeCards = (defects, reported, codebook) => (codebook ? defects.filter(needsCode(codebook)) : []).map((r) => escapeCard(r, reported, {
  kind: CODE_KIND, question: 'Which kind of miss is this?', detail: codeDetail(r, reported),
  answers: codebook.codes.map(({ code, label }) => ({ id: code, label })),
}))

// The code answers come from the live item (built from the codebook), so they are checked there.
export const escapeCodeCorrections = (item, answerId) =>
  (item.answers.some((a) => a.id === answerId) ? [{ field: 'facts.escapeCode', to: answerId }] : null)

// codebook: the signed escape codebook or null (no escape-code cards without one).
export const escapeItems = (rows, jiraWrites = [], codebook = null) => {
  const reported = reportedKeys(rows)
  const defects = rows.filter(inEscapePopulation)
  const latest = latestWrites(jiraWrites)
  return [
    ...defects.filter(isCandidate).map((r) => escapeCard(r, reported, {
      kind: 'escape-candidate', question: 'Did the AI miss this defect?', answers: [...STEP_ANSWERS, { ...NOT_ESCAPE }],
    })),
    ...defects.filter(needsStep).map((r) => escapeCard(r, reported, {
      kind: 'escape-reason', question: 'Where did the AI miss this defect?', answers: [...STEP_ANSWERS],
    })),
    ...defects.filter((r) => failedWrite(r, latest)).map((r) => retryCard(r, reported, latest.get(keyOf(r)))),
    ...codeCards(defects, reported, codebook),
  ]
}

const stepAnswers = (toCorrections) => Object.fromEntries(ESCAPE_STEPS.map((s) => [s.answer, () => toCorrections(s.missedAt)]))

export const ESCAPE_ANSWERS = Object.freeze({
  'escape-candidate': {
    ...stepAnswers((step) => [{ field: 'facts.escapeState', to: 'confirmed' }, { field: 'facts.missedAt', to: step }]),
    'not-escape': () => [{ field: 'facts.escapeState', to: 'rejected' }],
  },
  'escape-reason': stepAnswers((step) => [{ field: 'facts.missedAt', to: step }]),
  // Retry records nothing: the answer handler rewrites the label for the item's key.
  [RETRY_KIND]: { [RETRY_ANSWER]: () => [] },
})
