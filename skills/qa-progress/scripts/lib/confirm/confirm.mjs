import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { assertConfirmRequest } from '../operations/requests.mjs'
import { REPOSITORY, suggestionRecordId } from '../pr/suggest.mjs'
import { CONFIRMATION_INDEX, batchRecordId, confirmableFactsOf, confirmationRecordId, readConfirmation } from './records.mjs'
import { assertOwnerAnswer } from './reviewer.mjs'
import { confirmAiCloseItem } from './ai-close.mjs'
import { confirmAiLabelItem } from './ai-label.mjs'

// confirm (T13-02, spec (b)/(c), amendments R2, R6, R7 and R8): appends the owner's answers, as mapped by QA Progress
// Reporter, as pr-confirmation revisions bound to (number, factsDigest). R items (T13-03, R10) are answered in ai-close.mjs. Only a malformed request, an unknown
// batch or one PR answered twice refuses the whole request; each answer is otherwise judged on its own: valid ones are saved, the rest are
// refused with a code (UNKNOWN_ITEM, STALE_REVISION, KIND_REQUIRED, COUNTS_REQUIRED) and stay open. The latest revision wins;
// an answer with the same values for the same facts is a no-op whatever its sourceRef or time. Basis is judged
// against the current suggestion (R8), not against what the batch showed.
const OPERATION = 'confirm'
const CONFIRMED_KEYS = ['kind', 'humanAssisted', 'tcsFixedCount', 'tcsNotFixedCount', 'loc']

export async function confirm(input, { store, approvedReviewer }) {
  assertConfirmRequest(input)
  assertOwnerAnswer(input, approvedReviewer)
  const answers = await withBatchItems(store, input.answers)
  const envelope = { actor: input.actor, recordedAt: input.now }
  let saved = [], refused = [], labelWrites = []
  for (const answer of answers) {
    const { labelWrite, ...outcome } = await confirmItem(store, answer, input, envelope)
    if (outcome.code) refused = [...refused, outcome]
    else saved = [...saved, outcome]
    if (labelWrite) labelWrites = [...labelWrites, labelWrite]
  }
  return { apiVersion: 'qa-progress/v1', operation: OPERATION, exitCode: 0, recordedAt: input.now, saved, refused, labelWrites }
}

// Every answer must name a stored batch, and no PR or AI close may be answered twice (through two batches), else nothing is
// written. An item number that batch doesn't have is refused for that answer only (`item` null).
async function withBatchItems(store, answers) {
  let resolved = []
  for (const answer of answers) {
    const batch = await store.read(batchRecordId(answer.batchId))
    if (!batch) throw new Error('INVALID_REQUEST')
    resolved = [...resolved, { ...answer, item: batch.snapshot.items.find(entry => entry.itemNo === answer.itemNo) ?? null }]
  }
  const subjects = resolved.filter(answer => answer.item).map(({ item }) => `${item.subject}:${item.ref}`)
  if (new Set(subjects).size !== subjects.length) throw new Error('INVALID_REQUEST')
  return resolved
}

async function confirmItem(store, answer, input, envelope) {
  if (!answer.item) return { batchId: answer.batchId, itemNo: answer.itemNo, ...unknownSubjectOf(answer.itemNo), code: 'UNKNOWN_ITEM' }
  if (answer.item.subject === 'ai-close') return confirmAiCloseItem(store, answer, input, envelope)
  if (answer.item.subject === 'ai-label') return confirmAiLabelItem(store, answer, input, envelope)
  return confirmPullRequestItem(store, answer, input, envelope)
}

// An unknown item names no subject: `number: null` for a P item, `issueKey: null` for an R item (review NB3).
const unknownSubjectOf = itemNo => (itemNo.startsWith('P') ? { number: null } : { issueKey: null })

async function confirmPullRequestItem(store, { batchId, itemNo, values, item }, input, envelope) {
  const reference = { batchId, itemNo, number: item.number }
  const facts = confirmableFactsOf(await store.read(suggestionRecordId(item.number)))
  const confirmed = valuesAsConfirmed(item.shown, values)
  const refusal = refusalOf(item, facts, confirmed)
  if (refusal) return { ...reference, code: refusal }
  const payload = { schema: 'qa-progress/v1', type: 'pr-confirmation', repository: REPOSITORY, number: item.number, batchId, itemNo,
    suggestionRevision: item.suggestionRevision, factsDigest: item.factsDigest, confirmed: withBlockLists(confirmed, facts.suggested),
    basis: isSuggestion(confirmed, facts.suggested) ? 'accepted-suggestion' : 'owner-corrected', sourceRef: input.sourceRef, reviewer: input.reviewer }
  return { ...reference, ...await saveConfirmation(store, payload, envelope) }
}

function refusalOf(item, facts, confirmed) {
  if (facts?.factsDigest !== item.factsDigest) return 'STALE_REVISION'
  if (confirmed.kind === 'unknown') return 'KIND_REQUIRED'
  if (confirmed.tcsFixedCount === null || confirmed.tcsNotFixedCount === null) return 'COUNTS_REQUIRED'
  return null
}

// Values not named keep the shown value (on a re-ask, the earlier answer).
const valuesAsConfirmed = (shown, values) =>
  Object.fromEntries(CONFIRMED_KEYS.map(key => [key, Object.hasOwn(values, key) ? values[key] : shown[key]]))

// The results block's TC lists are kept only while the confirmed counts are the block's counts.
function withBlockLists(confirmed, suggested) {
  const countsAsBlock = confirmed.tcsFixedCount === suggested.tcsFixedCount && confirmed.tcsNotFixedCount === suggested.tcsNotFixedCount
  return countsAsBlock && suggested.tcsFixed ? { ...confirmed, tcsFixed: suggested.tcsFixed, tcsNotFixed: suggested.tcsNotFixed } : confirmed
}

const isSuggestion = (confirmed, suggested) => CONFIRMED_KEYS.every(key => confirmed[key] === suggested[key])

async function saveConfirmation(store, payload, envelope) {
  const current = await readConfirmation(store, payload.number)
  if (current && isSameAnswer(current.snapshot, payload)) {
    // A replay re-adds the record to the index (an unchanged index is not rewritten), repairing a run that stopped
    // between the record and the index write (review B1a; as suggest.mjs does).
    await addToIndex(store, CONFIRMATION_INDEX, [confirmationRecordId(payload.number)], envelope)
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
