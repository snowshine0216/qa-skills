import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { assertConfirmBatchRequest } from '../operations/requests.mjs'
import { REPOSITORY, SUGGESTION_INDEX } from '../pr/suggest.mjs'
import { factsLine } from '../status/pull-requests.mjs'
import { BATCH_INDEX, batchRecordId, compareBatchIds, confirmableFactsOf, confirmationStateOf, readBatches,
  readConfirmation } from './records.mjs'

// confirm-batch (T13-02, spec (c), amendment R6): one numbered batch of the merged in-scope PRs whose current
// facts have no confirmation. Carried-over items come first (oldest first), then new ones by PR number
// descending. A same-day rerun writes a new batch only when the item set changed; an empty batch is not stored.
const OPERATION = 'confirm-batch'
const NOTHING = 'Nothing to confirm'
const UTC8_MS = 8 * 60 * 60 * 1000
const dateOf = instant => new Date(Date.parse(instant) + UTC8_MS).toISOString().slice(0, 10)
const sameDay = (leftBatchId, rightBatchId) => leftBatchId.slice(0, 10) === rightBatchId.slice(0, 10)
const itemKey = item => `${item.number}:${item.factsDigest}`

export async function confirmBatch(input, { store }) {
  assertConfirmBatchRequest(input)
  const pullRequests = await readPullRequests(store)
  const unreadLines = pullRequests.filter(pr => !pr.facts).map(unreadLine)
  const batches = await readBatches(store)
  const questions = pullRequests.filter(pr => pr.facts && pr.state !== 'confirmed').map(pr => questionOf(pr, batches))
  if (questions.length === 0) return result({ batchId: null, items: [], carriedOver: [] }, false, [NOTHING, ...unreadLines])
  const today = dateOf(input.now)
  const latestToday = batches.filter(batch => batch.batchId.startsWith(`${today}-`)).at(-1) ?? null
  if (latestToday && sameItems(latestToday.items, questions)) return result(latestToday, false, batchLines(latestToday, unreadLines))
  const batch = numberedBatch(nextBatchId(today, latestToday), input.now, questions)
  await saveBatch(store, batch, { actor: input.actor, recordedAt: input.now })
  return result(batch, true, batchLines(batch, unreadLines))
}

const result = ({ batchId, preparedAt = null, items, carriedOver }, written, lines) =>
  ({ apiVersion: 'qa-progress/v1', operation: OPERATION, exitCode: 0, batchId, written, preparedAt, items, carriedOver, lines })

async function readPullRequests(store) {
  let pullRequests = []
  for (const suggestion of await readIndexed(store, SUGGESTION_INDEX)) {
    const facts = confirmableFactsOf(suggestion)
    const confirmation = await readConfirmation(store, suggestion.snapshot.number)
    pullRequests = [...pullRequests, { number: suggestion.snapshot.number, suggestion, facts, confirmation,
      state: confirmationStateOf(confirmation, facts) }]
  }
  return pullRequests.sort((left, right) => right.number - left.number)
}

const unreadLine = ({ number, suggestion }) => `unread: #${number} (detail unavailable, HTTP ${suggestion.snapshot.detail.httpStatus ?? '–'})`

// One question: the facts to confirm, the values shown for them and the batch that first asked it.
function questionOf({ number, suggestion, facts, confirmation, state }, batches) {
  const { headRef, additions, deletions, resultsBlock, factsDigest, suggestionRevision, staleRead } = facts
  const prior = state === 'stale' ? priorAnswerOf(suggestion, confirmation) : null
  return { subject: 'pr', ref: `${REPOSITORY}#${number}`, number, suggestionRevision, factsDigest, headRef, additions, deletions,
    resultsBlock: blockSummaryOf(resultsBlock), staleRead, factsChanged: prior !== null, shown: shownValuesOf(facts.suggested, prior),
    firstAskedIn: firstAskedIn(batches, { number, factsDigest }) }
}

const blockSummaryOf = block => (block.state === 'invalid' ? { state: 'invalid', reason: block.reason } : { state: block.state })

const firstAskedIn = (batches, question) =>
  batches.find(batch => batch.items.some(item => itemKey(item) === itemKey(question)))?.batchId ?? null

// R6.8: a re-ask pre-fills the earlier answer for the owner-set fields (kind, human-assisted, and the counts
// when the owner corrected them); LOC and the results block always show the new facts.
function priorAnswerOf(suggestion, confirmation) {
  const { confirmed, suggestionRevision } = confirmation.snapshot
  const answered = suggestion.history.find(entry => entry.revisionId === suggestionRevision).snapshot.suggested
  const countsCorrected = confirmed.tcsFixedCount !== answered.tcsFixedCount || confirmed.tcsNotFixedCount !== answered.tcsNotFixedCount
  return { confirmed, countsCorrected }
}

function shownValuesOf(suggested, prior) {
  const counts = prior?.countsCorrected
    ? { tcsFixedCount: prior.confirmed.tcsFixedCount, tcsNotFixedCount: prior.confirmed.tcsNotFixedCount }
    : suggestedCountsOf(suggested)
  if (!prior) return { kind: suggested.kind, kindBasis: suggested.kindBasis, humanAssisted: suggested.humanAssisted, loc: suggested.loc, ...counts }
  return { kind: prior.confirmed.kind, kindBasis: 'earlier answer', humanAssisted: prior.confirmed.humanAssisted, loc: suggested.loc, ...counts }
}

function suggestedCountsOf({ tcsFixedCount, tcsNotFixedCount, tcsFixed, tcsNotFixed }) {
  const counts = { tcsFixedCount, tcsNotFixedCount }
  return tcsFixed === null ? counts : { ...counts, tcsFixed, tcsNotFixed }
}

const sameItems = (items, questions) =>
  digestValue(items.map(itemKey).sort()) === digestValue(questions.map(itemKey).sort())

const nextBatchId = (today, latestToday) => `${today}-${latestToday ? Number(latestToday.batchId.slice(11)) + 1 : 1}`

function numberedBatch(batchId, preparedAt, questions) {
  const carried = questions.filter(question => question.firstAskedIn !== null)
    .sort((left, right) => compareBatchIds(left.firstAskedIn, right.firstAskedIn) || right.number - left.number)
  const asked = questions.filter(question => question.firstAskedIn === null).map(question => ({ ...question, firstAskedIn: batchId }))
  const items = [...carried, ...asked].map((question, index) => ({ itemNo: `P${index + 1}`, ...question }))
  return { batchId, preparedAt, items, carriedOver: items.slice(0, carried.length).map(item => item.itemNo) }
}

async function saveBatch(store, batch, envelope) {
  const receipt = await appendAccepted(store, { id: batchRecordId(batch.batchId), kind: 'qa-progress-confirm-batch',
    sourceKey: `confirm-batch:${batch.batchId}:${digestValue(batch.items)}`,
    payload: { schema: 'qa-progress/v1', type: 'confirm-batch', ...batch } }, envelope)
  await verifiedReadback(store, receipt)
  await addToIndex(store, BATCH_INDEX, [receipt.id], envelope)
}

const batchLines = (batch, unreadLines) => [`Batch ${batch.batchId}`, ...batch.items.map(item => itemLine(batch.batchId, item)), ...unreadLines]

function itemLine(batchId, item) {
  const staleRead = item.staleRead ? ` · stale read (HTTP ${item.staleRead.httpStatus ?? '–'})` : ''
  const changed = item.factsChanged ? ' · facts changed' : ''
  const from = sameDay(item.firstAskedIn, batchId) ? '' : ` (from ${item.firstAskedIn.slice(5, 10)})`
  return `${item.itemNo} ${factsLine({ ...item, suggested: item.shown })}${staleRead}${changed}${from}`
}
