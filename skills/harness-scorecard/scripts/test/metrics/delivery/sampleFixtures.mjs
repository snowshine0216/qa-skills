// A drawn sample over the attribution fixture (attributionFixtures.mjs), for the T7 tests
// (SPEC-feature-delivery §5.3). The draw takes both features with an attribution (BCIN-6000, BCIN-6001)
// and all five attributions: BCIN-6160 → 6000 (R2, jira), BCIN-9003 → 6000 (R2, causation),
// BCIN-9005 → 6000 (customer, causation), BCVE-10283 → 6000 (customer, causation), BCIN-9004 → 6001
// (customer, jira). Answers go through the real queue: reviewQueue → answerToCorrections → applyCorrections.
import { applyCorrections } from '../../../../../../lib/scorecard-ledger/corrections.mjs'
import { drawSample, releaseAttributions, sampleLine } from '../../../lib/delivery/sampleDraw.mjs'
import { sampleRows } from '../../../lib/delivery/sampleRows.mjs'
import { answerToCorrections } from '../../../lib/queue/answer.mjs'
import { reviewQueue } from '../../../lib/queue/reviewQueue.mjs'
import { ATTRIBUTION_ROWS } from './attributionFixtures.mjs'

export const SAMPLE_AT = '2026-11-24T09:00:00.000Z'

export const lineAt = (at, rows = ATTRIBUTION_ROWS, seed = 7) =>
  sampleLine({ release: '26.12', seed, draw: drawSample({ attributions: releaseAttributions(rows, '26.12'), seed }), at })

// The ledger rows plus the rows of the given sample lines (as loadLedger builds them), uncorrected.
export const withSamples = (lines, rows = ATTRIBUTION_ROWS) => [...rows, ...sampleRows(lines)]

const itemFor = (defectKey, sampleAt) => (i) => i.kind === 'attribution-check' && i.defectKey === defectKey && i.sampleAt === sampleAt

// raw: uncorrected rows; answers: { [defectKey]: 'right' | 'wrong' | 'cant-tell' } on the cards of
// sample `sampleAt` → the corrections, after `prior`, each answered on the live queue of its moment.
export const answerCorrections = (raw, answers, { sampleAt = SAMPLE_AT, reasonText = 'checked the PR', prior = [] } = {}) =>
  Object.entries(answers).reduce((done, [defectKey, answer], i) => {
    const current = applyCorrections(raw, done)
    const item = reviewQueue(current).find(itemFor(defectKey, sampleAt))
    if (!item) throw new Error(`NO_CARD: ${defectKey}`)
    const result = answerToCorrections({ rows: current, body: { itemId: item.id, answer, reason: reasonText }, now: () => `2026-11-25T00:00:${String(done.length).padStart(2, '0')}.000Z`, newId: () => `c-${done.length}-${i}` })
    if (!result.ok) throw new Error(result.error)
    return [...done, ...result.corrections]
  }, prior)

export const answered = (raw, answers, options) => applyCorrections(raw, answerCorrections(raw, answers, options))
