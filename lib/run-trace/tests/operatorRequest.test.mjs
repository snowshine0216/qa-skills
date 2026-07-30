// PURE: the operator's own words, and what happens when they arrive twice.
//
// The producer for a field that has had a consumer since it was written:
// requestModel.mjs's parseRawRequestText mines task.raw_user_request_text for
// the seed Confluence URL, the supporting issue keys and the research topics —
// and nothing in the repo ever set it.
import { describe, it, expect } from 'vitest'
import { operatorRequestRecord, applyOperatorRequest, operatorRequestGap, CAPTURE_FIELD } from '../operatorRequest.mjs'

const AT = '2026-07-29T09:00:00.000Z'
const REQUEST = 'qa BCIN-8194, read the confluence page and do not enter defect-analysis mode'

// A run that never tried to capture the prompt and a run whose request file could
// not be READ are different facts, and both reduced to `operator_request: null` —
// the second one being silent is how an instrumentation failure passes for a
// choice. The gap record is its own field for a reason stated in the module: a
// variant of `operator_request` could be mistaken for a request by any reader
// that only checks the key's presence.
describe('operatorRequestGap', () => {
  it('records the reason and the moment it was established', () => {
    const gap = operatorRequestGap({ reason: 'no --request-file was passed', checkedAt: AT })
    expect(gap).toEqual({ captured: false, reason: 'no --request-file was passed', checked_at: AT, source: null })
  })

  it('carries the path it tried when there was one', () => {
    expect(operatorRequestGap({ reason: 'EACCES', checkedAt: AT, source: '/tmp/req.txt' }).source).toBe('/tmp/req.txt')
  })

  // A gap with no reason is the silence this record exists to remove.
  it('always states a reason, even when the caller supplies none', () => {
    expect(operatorRequestGap({}).reason).toMatch(/\S/)
  })

  it('is never mistakable for a captured request', () => {
    const gap = operatorRequestGap({ reason: 'nope', checkedAt: AT })
    expect(gap).not.toHaveProperty('text')
    expect(gap.captured).toBe(false)
    expect(CAPTURE_FIELD).not.toBe('operator_request')
  })
})

describe('operatorRequestRecord', () => {
  it('carries the text verbatim beside its hash', () => {
    const record = operatorRequestRecord(REQUEST, { capturedAt: AT, source: '--request-file' })
    expect(record).toMatchObject({ text: REQUEST, captured_at: AT, source: '--request-file' })
    expect(record.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(record.bytes).toBe(Buffer.byteLength(REQUEST, 'utf8'))
  })

  it('normalizes CRLF so the same request typed on two platforms hashes alike', () => {
    expect(operatorRequestRecord('a\r\nb').sha256).toBe(operatorRequestRecord('a\nb').sha256)
  })

  it('preserves internal newlines — a multi-line request is one request', () => {
    expect(operatorRequestRecord('line one\n\nline two').text).toBe('line one\n\nline two')
  })

  it('answers null for nothing, so an absent capture is never an empty string', () => {
    for (const nothing of ['', '   ', '\n', null, undefined]) {
      expect(operatorRequestRecord(nothing), JSON.stringify(nothing)).toBeNull()
    }
  })
})

describe('applyOperatorRequest — the first capture', () => {
  it('writes the text where requestModel has always looked for it', () => {
    const { task, run, applied } = applyOperatorRequest({}, {}, REQUEST, { capturedAt: AT })
    expect(task.raw_user_request_text).toBe(REQUEST)
    expect(run.operator_request.text).toBe(REQUEST)
    expect(applied).toBe(true)
  })

  it('does nothing, and says why, when no text was supplied', () => {
    const result = applyOperatorRequest({ a: 1 }, { b: 2 }, '')
    expect(result.applied).toBe(false)
    expect(result.reason).toMatch(/no request text/)
    expect(result.task).toEqual({ a: 1 })
    expect(result.run).toEqual({ b: 2 })
  })

  it('never mutates the task or run it is given', () => {
    const task = {}
    const run = {}
    applyOperatorRequest(task, run, REQUEST, { capturedAt: AT })
    expect(task).toEqual({})
    expect(run).toEqual({})
  })
})

describe('applyOperatorRequest — a second arrival', () => {
  const first = applyOperatorRequest({}, {}, REQUEST, { capturedAt: AT })

  it('is a no-op when the same text arrives again on a resume', () => {
    const again = applyOperatorRequest(first.task, first.run, REQUEST, { capturedAt: '2026-07-29T11:00:00.000Z' })
    expect(again.applied).toBe(false)
    expect(again.run.operator_request.captured_at).toBe(AT)
    expect(again.run.operator_request.amendments).toEqual([])
  })

  // applyRequestModel re-derives seed URLs and issue keys from this text on
  // EVERY load. Replacing it mid-run would re-route a run already half-executed
  // against the earlier request, so the original stays authoritative.
  it('keeps the original authoritative for routing when a different request arrives', () => {
    const amended = applyOperatorRequest(first.task, first.run, 'actually, also check BCIN-9999', {
      capturedAt: '2026-07-29T12:00:00.000Z',
    })
    expect(amended.task.raw_user_request_text).toBe(REQUEST)
    expect(amended.run.operator_request.text).toBe(REQUEST)
    expect(amended.applied).toBe(false)
  })

  // A changed ask mid-run is exactly the thing a reader needs to see later. It
  // must not become a silent no-op.
  it('records the different request as an amendment rather than discarding it', () => {
    const amended = applyOperatorRequest(first.task, first.run, 'actually, also check BCIN-9999', {
      capturedAt: '2026-07-29T12:00:00.000Z',
      source: '--request-file',
    })
    expect(amended.run.operator_request.amendments).toHaveLength(1)
    expect(amended.run.operator_request.amendments[0]).toMatchObject({
      text: 'actually, also check BCIN-9999',
      captured_at: '2026-07-29T12:00:00.000Z',
    })
    expect(amended.reason).toMatch(/amendment/)
  })

  it('accumulates a third amendment rather than replacing the second', () => {
    const second = applyOperatorRequest(first.task, first.run, 'amendment one', { capturedAt: AT })
    const third = applyOperatorRequest(second.task, second.run, 'amendment two', { capturedAt: AT })
    expect(third.run.operator_request.amendments.map((row) => row.text))
      .toEqual(['amendment one', 'amendment two'])
  })
})
