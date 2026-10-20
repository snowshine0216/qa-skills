import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { assertConfirmRequest } from '../operations/requests.mjs'
import { REPOSITORY, suggestionRecordId } from '../pr/suggest.mjs'
import { CONFIRMATION_INDEX, batchRecordId, confirmableFactsOf, confirmationRecordId, readConfirmation } from './records.mjs'
import { assertOwnerAnswer } from './reviewer.mjs'

// confirm (T13-02, spec (b)/(c), amendments R2, R6 and R7): appends the owner's answers, as mapped by QA Progress
// Reporter, as pr-confirmation revisions bound to (number, factsDigest). Only a malformed request or an unknown
// batch refuses the whole request; each answer is otherwise judged on its own: valid ones are saved, the rest are
// refused with a code (UNKNOWN_ITEM, STALE_REVISION, KIND_REQUIRED, COUNTS_REQUIRED) and stay open. The latest revision wins;
// an answer with the same values for the same facts is a no-op whatever its sourceRef or time.
const OPERATION = 'confirm'
const CONFIRMED_KEYS = ['kind', 'humanAssisted', 'tcsFixedCount', 'tcsNotFixedCount', 'loc']

export async function confirm(input, { store, approvedReviewer }) {
  assertConfirmRequest(input)
  assertOwnerAnswer(input, approvedReviewer)
  const answers = await withBatchItems(store, input.answers)
  const envelope = { actor: input.actor, recordedAt: input.now }
  let saved = [], refused = []
  for (const answer of answers) {
    const outcome = await confirmItem(store, answer, input, envelope)
    if (outcome.code) refused = [...refused, outcome]
    else saved = [...saved, outcome]
  }
  return { apiVersion: 'qa-progress/v1', operation: OPERATION, exitCode: 0, recordedAt: input.now, saved, refused }
}

// Every answer must name a stored batch, else nothing is written. An item number that batch doesn't have is
// refused for that answer only (`item` null).
async function withBatchItems(store, answers) {
  let resolved = []
  for (const answer of answers) {
    const batch = await store.read(batchRecordId(answer.batchId))
    if (!batch) throw new Error('INVALID_REQUEST')
    resolved = [...resolved, { ...answer, item: batch.snapshot.items.find(entry => entry.itemNo === answer.itemNo) ?? null }]
  }
  return resolved
}

async function confirmItem(store, { batchId, itemNo, values, item }, input, envelope) {
  if (!item) return { batchId, itemNo, number: null, code: 'UNKNOWN_ITEM' }
  const reference = { batchId, itemNo, number: item.number }
  const refusal = await refusalOf(store, item, valuesAsConfirmed(item.shown, values))
  if (refusal) return { ...reference, code: refusal }
  const payload = { schema: 'qa-progress/v1', type: 'pr-confirmation', repository: REPOSITORY, number: item.number, batchId, itemNo,
    suggestionRevision: item.suggestionRevision, factsDigest: item.factsDigest, confirmed: valuesAsConfirmed(item.shown, values),
    basis: isAsShown(item.shown, values) ? 'accepted-suggestion' : 'owner-corrected', sourceRef: input.sourceRef, reviewer: input.reviewer }
  return { ...reference, ...await saveConfirmation(store, payload, envelope) }
}

async function refusalOf(store, item, confirmed) {
  const facts = confirmableFactsOf(await store.read(suggestionRecordId(item.number)))
  if (facts?.factsDigest !== item.factsDigest) return 'STALE_REVISION'
  if (confirmed.kind === 'unknown') return 'KIND_REQUIRED'
  if (confirmed.tcsFixedCount === null || confirmed.tcsNotFixedCount === null) return 'COUNTS_REQUIRED'
  return null
}

// Values not named keep the shown value. TC lists are kept only while the counts are the shown ones.
function valuesAsConfirmed(shown, values) {
  const confirmed = Object.fromEntries(CONFIRMED_KEYS.map(key => [key, Object.hasOwn(values, key) ? values[key] : shown[key]]))
  const countsAsShown = confirmed.tcsFixedCount === shown.tcsFixedCount && confirmed.tcsNotFixedCount === shown.tcsNotFixedCount
  return countsAsShown && shown.tcsFixed ? { ...confirmed, tcsFixed: shown.tcsFixed, tcsNotFixed: shown.tcsNotFixed } : confirmed
}

const isAsShown = (shown, values) => Object.entries(values).every(([key, value]) => shown[key] === value)

async function saveConfirmation(store, payload, envelope) {
  const current = await readConfirmation(store, payload.number)
  if (current && isSameAnswer(current.snapshot, payload)) {
    return { basis: current.snapshot.basis, revision: current.history.length, replay: true }
  }
  const revision = (current?.history.length ?? 0) + 1
  const receipt = await appendAccepted(store, { id: confirmationRecordId(payload.number), kind: 'qa-progress-pr-confirmation',
    sourceKey: `pr-confirmation:${REPOSITORY}#${payload.number}:r${revision}:${digestValue(payload)}`, payload }, envelope)
  await verifiedReadback(store, receipt)
  await addToIndex(store, CONFIRMATION_INDEX, [receipt.id], envelope)
  return { basis: payload.basis, revision, replay: false }
}

const isSameAnswer = (saved, answer) => saved.factsDigest === answer.factsDigest &&
  digestValue(saved.confirmed) === digestValue(answer.confirmed)
