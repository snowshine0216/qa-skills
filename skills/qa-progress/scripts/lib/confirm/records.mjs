import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readIndexed } from '../ledger/index.mjs'
import { REPOSITORY } from '../pr/suggest.mjs'

// T13-02 record families shared by confirm-batch, confirm and the pr-tags view (spec (b), amendments R2, R6).
export const BATCH_INDEX = 'confirm-batches'
export const CONFIRMATION_INDEX = 'pr-confirmations'
export const batchRecordId = batchId => `qp-batch-${batchId}`
export const confirmationRecordId = number => `qp-prconf-${digestValue(`${REPOSITORY}#${number}`).slice(0, 40)}`

const isOk = snapshot => snapshot.detail.state === 'ok'

// What an owner confirms is the latest successful read (R2): a failed re-read keeps it, marked as a stale
// read. A PR that was never read has nothing to confirm (null).
export function confirmableFactsOf(suggestion) {
  const index = suggestion.history.findLastIndex(entry => isOk(entry.snapshot))
  if (index < 0) return null
  const { snapshot, revisionId } = suggestion.history[index]
  const staleRead = isOk(suggestion.snapshot) ? null : { httpStatus: suggestion.snapshot.detail.httpStatus }
  return { ...snapshot, suggestionRevision: revisionId, staleRead }
}

// A confirmation counts only while it is bound to the current facts digest (R2).
export function confirmationStateOf(confirmation, facts) {
  if (!confirmation) return 'none'
  return confirmation.snapshot.factsDigest === facts?.factsDigest ? 'confirmed' : 'stale'
}

export const readConfirmation = (store, number) => store.read(confirmationRecordId(number))

// Batch ids are `<UTC+8 YYYY-MM-DD>-<seq>` (R6.1); they sort by date, then by seq as a number.
const batchOrderOf = batchId => [batchId.slice(0, 10), Number(batchId.slice(11))]
export function compareBatchIds(left, right) {
  const [leftDate, leftSeq] = batchOrderOf(left), [rightDate, rightSeq] = batchOrderOf(right)
  return leftDate === rightDate ? leftSeq - rightSeq : leftDate.localeCompare(rightDate)
}

// One question's identity across batches: a PR's (number, facts digest) or an AI close's (key, candidate revision).
export const itemKey = item => {
  if (item.subject === 'ai-close') return `${item.issueKey}:${item.candidateRevision}`
  return `${item.subject === 'ai-label' ? item.issueKey : item.number}:${item.factsDigest}`
}

// The batch that first asked this exact question, else null.
export const firstAskedIn = (batches, question) =>
  batches.find(batch => batch.items.some(item => itemKey(item) === itemKey(question)))?.batchId ?? null

export async function readBatches(store) {
  return (await readIndexed(store, BATCH_INDEX)).map(record => record.snapshot)
    .sort((left, right) => compareBatchIds(left.batchId, right.batchId))
}
