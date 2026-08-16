import { appendJournalSegment } from '../journal/segment.mjs'

const append = (stream, { path, writerId, event, deps } = {}) =>
  appendJournalSegment({ path, writerId, event: { stream, ...event }, deps })

export const appendDeltaSegment = (input) => append('notification-delta', input)
export const appendOutboxSegment = (input) => append('notification-outbox', input)
export const appendInclusionSegment = (input) => append('notification-inclusion', input)
