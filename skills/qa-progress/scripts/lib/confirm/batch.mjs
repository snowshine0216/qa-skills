import { candidateTimeGaps, dailyQuestions, historicalQuestions } from '../daily/confirmation.mjs'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { readIndexed } from '../ledger/index.mjs'
import { batchesWithToday, saveBatch } from './batch-publication.mjs'
import { assertConfirmBatchRequest } from '../operations/requests.mjs'
import { REPOSITORY, SUGGESTION_INDEX } from '../pr/suggest.mjs'
import { factsLine, yesNo } from '../status/pull-requests.mjs'
import { compareBatchIds, confirmableFactsOf, confirmationStateOf, firstAskedIn, itemKey,
  readConfirmation } from './records.mjs'
import { aiCloseLine, aiCloseQuestions, notShownIn, numberedAiCloseItems } from './ai-close.mjs'
import { aiLabelLine, aiLabelQuestions, numberedAiLabelItems } from './ai-label.mjs'

// confirm-batch (T13-02, spec (c), amendment R6): one numbered batch of the merged in-scope PRs whose current
// facts have no confirmation. Carried-over items come first (oldest first), then new ones by PR number
// descending. T13-03 (amendment R10) adds R items, numbered separately after the P items: AI-close candidates
// with no answer, then labelled closes no batch has shown yet (counted; shown once). A same-day rerun writes a new batch only when the item set changed; an empty batch is not stored.
// Today's batches are found by their record ids, so a run that stopped between a batch record and its index
// write is repaired, never renumbered or revised (review B1b).
const OPERATION = 'confirm-batch'
const NOTHING = 'Nothing to confirm'
const UTC8_MS = 8 * 60 * 60 * 1000
const dateOf = instant => new Date(Date.parse(instant) + UTC8_MS).toISOString().slice(0, 10)
const sameDay = (leftBatchId, rightBatchId) => leftBatchId.slice(0, 10) === rightBatchId.slice(0, 10)

export async function confirmBatch(input, deps) {
  assertConfirmBatchRequest(input)
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const batch = await prepareBatch(input, deps)
    if (batch) return batch
  }
  throw new Error('BATCH_ALLOCATION_CONTENTION')
}

async function prepareBatch(input, { store, window, candidateEvents, beforePublish }) {
  const envelope = { actor: input.actor, recordedAt: input.now }
  const today = dateOf(input.now)
  const pullRequests = await readPullRequests(store)
  const unreadLines = pullRequests.filter(pr => !pr.facts).map(unreadLine)
  const batches = await batchesWithToday(store, today, envelope)
  const allPrs = pullRequests.filter(pr => pr.facts && pr.state !== 'confirmed').map(pr => ({ ...questionOf(pr, batches),
    ...(window && { mergedAt: pr.facts.mergedAt }) }))
  const allCloses = await aiCloseQuestions(store, batches), allLabels = await aiLabelQuestions(store, batches)
  const timestampGaps = window ? candidateTimeGaps([...allPrs, ...allCloses.candidates, ...allCloses.labelled, ...allLabels], candidateEvents) : undefined
  const backlog = window ? historicalQuestions([...allPrs, ...allCloses.candidates, ...allLabels], window, batches, candidateEvents) : undefined
  const prQuestions = dailyQuestions(allPrs, window, candidateEvents), aiLabels = dailyQuestions(allLabels, window, candidateEvents)
  const aiCloses = { candidates: dailyQuestions(allCloses.candidates, window, candidateEvents), labelled: dailyQuestions(allCloses.labelled, window, candidateEvents) }
  const open = [...prQuestions, ...aiCloses.candidates, ...aiLabels]
  const newlyLabelled = notShownIn(aiCloses.labelled, aiCloseBatches(batches))
  if (open.length === 0 && newlyLabelled.length === 0) {
    return checkpointChoice(null, result({ batchId: null, items: [], carriedOver: [] }, false, [NOTHING, ...unreadLines], backlog, timestampGaps), beforePublish)
  }
  const latestToday = batches.filter(batch => batch.batchId.startsWith(`${today}-`)).at(-1) ?? null
  if (latestToday && sameItems(latestToday.items, [...open, ...labelledShownOnlyIn(latestToday, aiCloses.labelled, batches)])) {
    return checkpointChoice(latestToday, result(latestToday, false, batchLines(latestToday, unreadLines), backlog, timestampGaps), beforePublish)
  }
  const batch = numberedBatch(nextBatchId(today, latestToday), input.now, prQuestions,
    { candidates: aiCloses.candidates, labelled: newlyLabelled }, aiLabels)
  const selected = await checkpointChoice(batch, result(batch, true, batchLines(batch, unreadLines), backlog, timestampGaps), beforePublish)
  if (!await saveBatch(store, batch, envelope)) return null
  return selected
}

async function checkpointChoice(batch, result, beforePublish) {
  await beforePublish?.({ batch, result })
  return result
}

// A same-day rerun compares against the latest batch as it was written: the labelled closes it showed first.
const labelledShownOnlyIn = (latestToday, labelled, batches) =>
  notShownIn(labelled, aiCloseBatches(batches.filter(batch => batch.batchId !== latestToday.batchId)))

const aiCloseBatches = batches => batches.map(batch => ({ ...batch, items: batch.items.filter(item => item.subject === 'ai-close') }))

const result = ({ batchId, preparedAt = null, items, carriedOver }, written, lines, backlog, gaps) =>
  ({ apiVersion: 'qa-progress/v1', operation: OPERATION, exitCode: 0, batchId, written, preparedAt, items, carriedOver, lines, ...(backlog && { backlog, gaps }) })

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
    ...(prior && { countsFromEarlierAnswer: prior.countsCorrected, nowSuggests: ownerSetValuesOf(facts.suggested) }),
    firstAskedIn: firstAskedIn(batches, { number, factsDigest }) }
}

const ownerSetValuesOf = ({ kind, humanAssisted, tcsFixedCount, tcsNotFixedCount }) => ({ kind, humanAssisted, tcsFixedCount, tcsNotFixedCount })

const blockSummaryOf = block => (block.state === 'invalid' ? { state: 'invalid', reason: block.reason } : { state: block.state })

// R6.8: a re-ask pre-fills the earlier answer for the owner-set fields (kind, human-assisted, and the counts
// when the owner corrected them); LOC and the results block always show the new facts. R8: each pre-filled field
// also names what the suggestion now says when that differs (see earlierAnswerNotes).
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

function numberedBatch(batchId, preparedAt, prQuestions, aiCloses, aiLabels) {
  const pullRequests = numberedPullRequests(batchId, prQuestions)
  const aiCloseItems = numberedAiCloseItems(batchId, aiCloses.candidates, aiCloses.labelled)
  const aiLabelItems = numberedAiLabelItems(batchId, aiLabels)
  return { batchId, preparedAt, items: [...pullRequests.items, ...aiCloseItems.items, ...aiLabelItems.items],
    carriedOver: [...pullRequests.carriedOver, ...aiCloseItems.carriedOver, ...aiLabelItems.carriedOver] }
}

function numberedPullRequests(batchId, questions) {
  const carried = questions.filter(question => question.firstAskedIn !== null)
    .sort((left, right) => compareBatchIds(left.firstAskedIn, right.firstAskedIn) || right.number - left.number)
  const asked = questions.filter(question => question.firstAskedIn === null).map(question => ({ ...question, firstAskedIn: batchId }))
  const items = [...carried, ...asked].map((question, index) => ({ itemNo: `P${index + 1}`, ...question }))
  return { items, carriedOver: items.slice(0, carried.length).map(item => item.itemNo) }
}

const batchLines = (batch, unreadLines) => [`Batch ${batch.batchId}`, ...batch.items.map(item => itemLine(batch.batchId, item)), ...unreadLines]

function itemLine(batchId, item) {
  const from = sameDay(item.firstAskedIn, batchId) ? '' : ` (from ${item.firstAskedIn.slice(5, 10)})`
  if (item.subject === 'ai-label') return aiLabelLine(item, from)
  return item.subject === 'ai-close' ? aiCloseLine(item, from) : pullRequestLine(item, from)
}

function pullRequestLine(item, from) {
  const staleRead = item.staleRead ? ` · stale read (HTTP ${item.staleRead.httpStatus ?? '–'})` : ''
  const changed = item.factsChanged ? ' · facts changed' : ''
  return `${item.itemNo} ${factsLine({ ...item, suggested: item.shown }, earlierAnswerNotes(item))}${staleRead}${changed}${from}`
}

// R8: `(earlier answer)` when the earlier answer equals the new suggestion, else both, e.g.
// `(earlier answer; now suggests new-automation)`, `(earlier answer; block now says 4 / 0)`, or, when the new
// facts give no counts (no results block), `(earlier answer; no block now)` (R9.2).
function earlierAnswerNotes({ factsChanged, shown, nowSuggests, countsFromEarlierAnswer }) {
  if (!factsChanged) return {}
  const note = (same, now) => (same ? ' (earlier answer)' : ` (earlier answer; ${now})`)
  const notes = { kind: note(shown.kind === nowSuggests.kind, `now suggests ${nowSuggests.kind}`).slice(2, -1),
    assisted: note(shown.humanAssisted === nowSuggests.humanAssisted, `now suggests ${yesNo(nowSuggests.humanAssisted)}`) }
  if (!countsFromEarlierAnswer) return notes
  const sameCounts = shown.tcsFixedCount === nowSuggests.tcsFixedCount && shown.tcsNotFixedCount === nowSuggests.tcsNotFixedCount
  const blockNow = nowSuggests.tcsFixedCount === null ? 'no block now' : `block now says ${nowSuggests.tcsFixedCount} / ${nowSuggests.tcsNotFixedCount}`
  return { ...notes, counts: note(sameCounts, blockNow) }
}
