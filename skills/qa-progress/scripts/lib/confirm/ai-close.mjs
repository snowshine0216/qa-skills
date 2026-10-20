import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { yesNo } from '../status/pull-requests.mjs'
import { AI_CLOSE_CONFIRMATION_INDEX, aiCloseConfirmationRecordId, byResolvedDesc, readAiCloseConfirmation, readCandidate,
  readCandidates, statusText } from '../rtt/ai-closes.mjs'
import { compareBatchIds, firstAskedIn } from './records.mjs'

// T13-03 (spec (c)/(d), amendment R10): the R items of a confirm batch and the owner's answers to them.
// A candidate (miss check) is asked `AI close?` until answered. A labelled close counts without an answer; it is
// shown once, as a counted R item that the owner can overrule with `no` (and reverse that with yes, R11), and is
// never carried over.

// Candidates with no answer, and every labelled close; confirm-batch keeps the labelled ones no batch has shown.
export async function aiCloseQuestions(store, batches) {
  let candidates = [], labelled = []
  for (const candidate of await readCandidates(store)) {
    if (candidate.signal === 'label') labelled = [...labelled, questionOf(candidate, null)]
    else if (!await readAiCloseConfirmation(store, candidate.issueKey)) candidates = [...candidates, questionOf(candidate, batches)]
  }
  return { candidates, labelled }
}

const questionOf = ({ issueKey, candidateRevision, signal, hasLabel, status, resolution, resolvedAt }, batches) => {
  const question = { subject: 'ai-close', ref: issueKey, issueKey, candidateRevision, signal, hasLabel, status, resolution, resolvedAt,
    counted: signal === 'label' }
  return { ...question, firstAskedIn: batches ? firstAskedIn(batches, question) : null }
}

// R10 Q3: "newly labelled" = not shown in any of these batches.
export const notShownIn = (labelled, batches) =>
  labelled.filter(question => !batches.some(batch => batch.items.some(item => item.issueKey === question.issueKey)))

// R10 Q5: carried candidates (oldest batch first), then new candidates, then newly labelled; each by resolvedAt desc, key.
export function numberedAiCloseItems(batchId, candidates, labelled) {
  const carried = candidates.filter(question => question.firstAskedIn !== null)
    .sort((left, right) => compareBatchIds(left.firstAskedIn, right.firstAskedIn) || byResolvedDesc(left, right))
  const asked = [...candidates.filter(question => question.firstAskedIn === null).sort(byResolvedDesc), ...[...labelled].sort(byResolvedDesc)]
    .map(question => ({ ...question, firstAskedIn: batchId }))
  const items = [...carried, ...asked].map((question, index) => ({ itemNo: `R${index + 1}`, ...question }))
  return { items, carriedOver: items.slice(0, carried.length).map(item => item.itemNo) }
}

// `R1 SYN-101 Done (Not Reproducible) 10-20 08:32 · label: no · AI close?` or `… · label: yes · counted`.
export const aiCloseLine = (item, from) => `${item.itemNo} ${item.issueKey} ${statusText(item)} ${shortTime(item.resolvedAt)} · ` +
  `label: ${yesNo(item.hasLabel)} · ${item.counted ? 'counted' : 'AI close?'}${from}`

const shortTime = resolvedAt => (resolvedAt ? `${resolvedAt.slice(5, 10)} ${resolvedAt.slice(11, 16)}` : '–')

// R10 Q7: {} and yes are aiClose true. R12: only an unanswered candidate the label does not count is bound to the
// revision the batch showed (STALE_REVISION); otherwise the answer binds to the issue key and is saved with the current
// candidateRevision (latest wins). `no`, and a yes that reverses a saved `no` (R11), are owner-corrected.
export async function confirmAiCloseItem(store, { batchId, itemNo, values, item }, input, envelope) {
  const reference = { batchId, itemNo, issueKey: item.issueKey }
  const candidate = await readCandidate(store, item.issueKey)
  const current = await readAiCloseConfirmation(store, item.issueKey)
  if (!item.counted && !current && candidate?.candidateRevision !== item.candidateRevision) return { ...reference, code: 'STALE_REVISION' }
  const aiClose = values.aiClose ?? true
  if (aiClose && keepsSavedAnswer(item, current, input.okAll)) return { ...reference, ...savedAnswerOf(item, current), replay: true }
  const payload = { schema: 'qa-progress/v1', type: 'ai-close-confirmation', issueKey: item.issueKey, batchId, itemNo,
    candidateRevision: candidate.candidateRevision, aiClose, basis: aiClose && !item.counted ? 'accepted-suggestion' : 'owner-corrected',
    sourceRef: input.sourceRef, reviewer: input.reviewer }
  return { ...reference, aiClose, ...await saveAiCloseConfirmation(store, payload, current, envelope) }
}

// A yes that writes nothing: on a counted item, unless it reverses a saved `no` (R11); under `ok all` (R12), on a
// counted item or over a saved `no`.
function keepsSavedAnswer(item, current, okAll) {
  const reversesNo = current?.snapshot.aiClose === false
  return okAll ? item.counted || reversesNo : item.counted && !reversesNo
}

function savedAnswerOf(item, current) {
  const aiClose = current?.snapshot.aiClose ?? true
  const basis = aiClose && item.counted ? 'counted-by-label' : current.snapshot.basis
  return { aiClose, basis, revision: current?.history.length ?? 0 }
}

const isSameAnswer = (saved, answer) => saved.candidateRevision === answer.candidateRevision && saved.aiClose === answer.aiClose

async function saveAiCloseConfirmation(store, payload, current, envelope) {
  const id = aiCloseConfirmationRecordId(payload.issueKey)
  if (current && isSameAnswer(current.snapshot, payload)) {
    await addToIndex(store, AI_CLOSE_CONFIRMATION_INDEX, [id], envelope)
    return { basis: current.snapshot.basis, revision: current.history.length, replay: true }
  }
  const revision = (current?.history.length ?? 0) + 1
  const receipt = await appendAccepted(store, { id, kind: 'qa-progress-ai-close-confirmation',
    sourceKey: `ai-close-confirmation:${payload.issueKey}:r${revision}:${digestValue(payload)}`, payload }, envelope)
  await verifiedReadback(store, receipt)
  await addToIndex(store, AI_CLOSE_CONFIRMATION_INDEX, [receipt.id], envelope)
  return { basis: payload.basis, revision, replay: false }
}
