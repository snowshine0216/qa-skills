import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { AI_LABEL_ISSUE_INDEX, aiLabelIssueRecordId } from '../ai-labels/sources.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { compareBatchIds, firstAskedIn } from './records.mjs'

export const AI_LABEL_CONFIRMATION_INDEX = 'ai-label-confirmations'
const confirmationRecordId = issueKey => `qp-ailblconf-${digestValue(issueKey).slice(0, 40)}`
const LABELS = ['discovered', 'filed', 'assisted']

export async function aiLabelQuestions(store, batches) {
  let questions = []
  for (const candidate of await readIndexed(store, AI_LABEL_ISSUE_INDEX)) {
    const confirmation = await store.read(confirmationRecordId(candidate.snapshot.issueKey))
    if (wouldAsk(candidate.snapshot, confirmation)) questions = [...questions, questionOf(candidate, confirmation, batches)]
  }
  return questions
}

const wouldAsk = (candidate, confirmation) => candidate.signal === 'miss-scan' && candidate.presence === 'listed' &&
  !confirmation?.snapshot.labelWrite && confirmation?.snapshot.factsDigest !== candidate.factsDigest

function questionOf({ snapshot, revisionId }, confirmation, batches) {
  const { issueKey, factsDigest, issuetype, createdAt, reporterIsOwner, q4Tracked, aiLabels } = snapshot
  const question = { subject: 'ai-label', ref: issueKey, issueKey, candidateRevision: revisionId, factsDigest,
    factsChanged: Boolean(confirmation), shown: { issuetype, createdAt, reporterIsOwner, q4Tracked, aiLabels,
      ...(confirmation && { earlierAnswer: confirmation.snapshot.labels }) } }
  return { ...question, firstAskedIn: firstAskedIn(batches, question) }
}

const byCreatedDesc = (left, right) => right.shown.createdAt.localeCompare(left.shown.createdAt) ||
  left.issueKey.localeCompare(right.issueKey, 'en', { numeric: true })

export function numberedAiLabelItems(batchId, questions) {
  const carried = questions.filter(question => question.firstAskedIn !== null)
    .sort((left, right) => compareBatchIds(left.firstAskedIn, right.firstAskedIn) || byCreatedDesc(left, right))
  const asked = questions.filter(question => question.firstAskedIn === null).sort(byCreatedDesc)
    .map(question => ({ ...question, firstAskedIn: batchId }))
  const items = [...carried, ...asked].map((question, index) => ({ itemNo: `D${index + 1}`, ...question }))
  return { items, carriedOver: items.slice(0, carried.length).map(item => item.itemNo) }
}

export function aiLabelLine({ itemNo, issueKey, shown, factsChanged }, from) {
  const owner = shown.reporterIsOwner ? ' · reported by you' : ''
  const q4 = shown.q4Tracked ? ' · xuyin_q4_2026' : ''
  const earlier = factsChanged ? ` · earlier answer: ${shown.earlierAnswer.join(' ') || 'none'}` : ''
  return `${itemNo} ${issueKey} ${shown.issuetype} · created ${shown.createdAt.slice(5, 10)}${owner}${q4}` +
    ` · AI labels: none${earlier} · which apply?${factsChanged ? ' · facts changed' : ''}${from}`
}

export async function confirmAiLabelItem(store, { batchId, itemNo, values, item }, input, envelope) {
  const reference = { batchId, itemNo, issueKey: item.issueKey }
  const answer = values.labels ?? (input.okAll ? item.shown.earlierAnswer ?? [] : undefined)
  const normalized = answer?.map(normalizeLabel)
  const refusal = labelsRefusalOf(normalized)
  if (refusal) return { ...reference, code: refusal }
  const candidate = await store.read(aiLabelIssueRecordId(item.issueKey))
  const current = await store.read(confirmationRecordId(item.issueKey))
  if (candidate.snapshot.factsDigest !== item.factsDigest && wouldAsk(candidate.snapshot, current)) return { ...reference, code: 'STALE_REVISION' }
  const labels = LABELS.filter(label => normalized.includes(label))
  const payload = { schema: 'qa-progress/v1', type: 'ai-label-confirmation', ...reference,
    candidateRevision: candidate.revisionId, factsDigest: candidate.snapshot.factsDigest, labels,
    basis: values.labels === undefined && input.okAll && !item.factsChanged ? 'ok-all-none' : 'owner-answer',
    sourceRef: input.sourceRef, reviewer: input.reviewer }
  return { ...reference, ...await saveConfirmation(store, payload, current, candidate.snapshot, envelope) }
}

function normalizeLabel(value) {
  const label = value.toLowerCase()
  const short = label.slice(3)
  return label.startsWith('ai-') && [...LABELS, 'fix-confirmation', 'escaped'].includes(short) ? short : label
}

function labelsRefusalOf(labels) {
  if (!labels) return 'LABELS_REQUIRED'
  if (labels.some(label => ['fix-confirmation', 'escaped'].includes(label))) return 'LABEL_NOT_ALLOWED'
  if (labels.some(label => ![...LABELS, 'none'].includes(label))) return 'UNKNOWN_LABEL'
  if (new Set(labels).size !== labels.length) return 'DUPLICATE_LABEL'
  if (labels.includes('none') && labels.length > 1) return 'LABEL_NOT_ALLOWED'
  return null
}

async function saveConfirmation(store, payload, current, candidate, envelope) {
  const id = confirmationRecordId(payload.issueKey)
  if (current && current.snapshot.factsDigest === payload.factsDigest && digestValue(current.snapshot.labels) === digestValue(payload.labels)) {
    await addToIndex(store, AI_LABEL_CONFIRMATION_INDEX, [id], envelope)
    return savedAnswerOf(current.snapshot, id, current.history.length, true)
  }
  const revision = (current?.history.length ?? 0) + 1
  const addLabels = payload.labels.map(label => `ai-${label}`).filter(label => !candidate.aiLabels.includes(label))
  const labelWrite = addLabels.length ? { labels: addLabels,
    sha256: digestValue({ issueKey: payload.issueKey, addLabels, confirmationId: `${id}:r${revision}` }) } : null
  const saved = { ...payload, labelWrite }
  let receipt
  try {
    receipt = await appendAccepted(store, { id, kind: 'qa-progress-ai-label-confirmation',
      sourceKey: `ai-label-confirmation:${payload.issueKey}:r${revision}:${digestValue(saved)}`, payload: saved,
      expectedRevision: current?.revisionId ?? null }, envelope)
  } catch (error) {
    if (error.message !== 'STALE_REVISION') throw error
    return { code: 'STALE_REVISION' }
  }
  await verifiedReadback(store, receipt)
  await addToIndex(store, AI_LABEL_CONFIRMATION_INDEX, [id], envelope)
  return savedAnswerOf(saved, id, revision, false)
}

function savedAnswerOf(payload, id, revision, replay) {
  const { issueKey, labels, basis, batchId, itemNo, sourceRef, labelWrite } = payload
  const confirmationId = `${id}:r${revision}`
  return { labels, basis, revision, replay, confirmationId, labelWrite: labelWrite &&
    { issueKey, addLabels: labelWrite.labels, confirmationId, batchId, itemNo, sourceRef, sha256: labelWrite.sha256 } }
}
