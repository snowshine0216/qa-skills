import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readDraft } from '../overlay/draftSchema.mjs'
import { fieldsChanged } from '../overlay/feedback.mjs'
import { scoreOriginalProposal } from './adjudication.mjs'
import { REVIEW_EVENT_SCHEMA_VERSION } from './schema.mjs'

export function reviewEventsPath(outputRoot) {
  return join(outputRoot, 'reviews', 'events.jsonl')
}

const overlayShape = (value) => ({
  deliverySurface: value?.deliverySurface ?? [],
  capability: value?.capability ?? [],
  rcaClass: value?.rcaClass ?? null,
  rcaGist: value?.rcaGist ?? null,
})

export function buildReviewEvent(input = {}) {
  return {
    schemaVersion: REVIEW_EVENT_SCHEMA_VERSION,
    reasons: [...(input.reasons ?? [])],
    inclusionProbability: input.inclusionProbability ?? null,
    snapshotId: input.snapshotId ?? null,
    evidenceDigest: input.evidenceDigest ?? null,
    classifierVersion: input.classifierVersion ?? null,
    rubricVersion: input.rubricVersion ?? null,
    policyVersion: input.policyVersion ?? null,
    originalProposed: input.originalProposed ?? null,
    reviewedValue: input.reviewedValue ?? null,
    reviewerId: input.reviewerId ?? 'overlay-clerk',
    reviewedAt: input.reviewedAt ?? new Date().toISOString(),
    adjudicationState: input.adjudicationState ?? 'recorded',
    outcome: input.outcome,
    ...(input.key ? { key: input.key } : {}),
    ...(input.field ? { field: input.field } : {}),
  }
}

export async function appendReviewEvent(outputRoot, event) {
  await mkdir(join(outputRoot, 'reviews'), { recursive: true })
  await appendFile(reviewEventsPath(outputRoot), `${JSON.stringify(event)}\n`)
  return reviewEventsPath(outputRoot)
}

export async function listReviewEvents(outputRoot) {
  const text = await readFile(reviewEventsPath(outputRoot), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  })
  return text.split('\n').filter((line) => line.length > 0).map((line) => JSON.parse(line))
}

export const hasBlindJudgment = (events, key) =>
  (events ?? []).some((event) => event.key === key && event.adjudicationState === 'blind-judgment')

export async function maybeAppendUnchangedReview({
  outputRoot,
  key,
  overlay,
  note,
  snapshotId,
  at,
  draft,
} = {}) {
  const source = draft === undefined ? await readDraft(outputRoot, key) : draft
  const trimmed = typeof note === 'string' ? note.trim() : ''
  if (!source || trimmed.length > 0) return null
  if (fieldsChanged(overlay, source).length > 0) return null
  const scored = scoreOriginalProposal({
    originalProposed: overlayShape(source),
    reviewedValue: overlayShape(overlay),
  })
  if (scored.outcome !== 'positive-unchanged') return null
  return appendReviewEvent(outputRoot, buildReviewEvent({
    key,
    outcome: 'positive-unchanged',
    originalProposed: overlayShape(source),
    reviewedValue: overlayShape(overlay),
    snapshotId: snapshotId ?? null,
    reviewedAt: at,
    reasons: ['unchanged-stamp'],
  }))
}
