import {
  appendReviewEvent,
  buildReviewEvent,
} from '../review/events.mjs'
import { QUALIFIABLE_FIELDS, REVIEW_OUTCOMES } from '../review/schema.mjs'
import { currentFrom } from './pin.mjs'

const isPlain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const invalid = () => ({ status: 400, error: 'invalid' })

async function recordEvent(options, fields) {
  const current = await currentFrom(options)
  await appendReviewEvent(options.outputRoot, buildReviewEvent({
    ...fields,
    snapshotId: current?.snapshotId ?? null,
  }))
}

export async function handleOverlayReview(options, body) {
  if (!options?.outputRoot || typeof body?.key !== 'string' || !isPlain(body)) return invalid()
  if (body.phase === 'blind-judgment') {
    await recordEvent(options, {
      key: body.key,
      outcome: 'accept',
      adjudicationState: 'blind-judgment',
      reviewedValue: body.judgment ?? null,
      reasons: ['blind-judgment'],
    })
    return { status: 200, body: { ok: true, revealed: true } }
  }
  if (!QUALIFIABLE_FIELDS.includes(body.field) || !REVIEW_OUTCOMES.includes(body.outcome)) {
    return invalid()
  }
  await recordEvent(options, {
    key: body.key,
    field: body.field,
    outcome: body.outcome,
    originalProposed: body.originalProposed ?? null,
    reviewedValue: body.reviewedValue ?? body.outcome,
  })
  return { status: 200, body: { ok: true } }
}
