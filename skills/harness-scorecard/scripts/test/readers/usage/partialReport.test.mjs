import { describe, expect, it } from 'vitest'
import { partialReport } from '../../../lib/readers/usage/partialReport.mjs'

const FIRST = '2026-11-20T02:16:00.000Z'
const FIRST_MS = Date.parse(FIRST)
const SLACK_MS = 2 * 60_000
const assistant = (timestamp) => JSON.stringify({ type: 'assistant', timestamp, message: { usage: { output_tokens: 1 } } })
const lines = [JSON.stringify({ type: 'user', timestamp: '2026-11-20T02:15:00.000Z' }), assistant(FIRST), assistant('2026-11-20T05:20:00.000Z')]

describe('partialReport', () => {
  it('keeps a start exactly SLACK_MS after the first usage as whole-session', () => {
    expect(partialReport(lines, { startTime: FIRST_MS + SLACK_MS })).toBe(null)
  })

  it('flags a start one millisecond past the slack as partial', () => {
    expect(partialReport(lines, { startTime: FIRST_MS + SLACK_MS + 1 })).toEqual({
      reportedPartial: true, reportedFrom: new Date(FIRST_MS + SLACK_MS + 1).toISOString(), firstUsageAt: FIRST,
    })
  })

  it('reads an ISO-string startTime', () => {
    expect(partialReport(lines, { startTime: '2026-11-20T05:20:00Z' })).toEqual({
      reportedPartial: true, reportedFrom: '2026-11-20T05:20:00.000Z', firstUsageAt: FIRST,
    })
  })

  it.each([0, -1, Number.NaN, Infinity])('ignores a non-positive or non-finite epoch startTime %j', (startTime) => {
    expect(partialReport(lines, { startTime })).toBe(null)
  })

  it('keeps a startTime before the first usage as whole-session', () => {
    expect(partialReport(lines, { startTime: FIRST_MS - 60_000 })).toBe(null)
  })

  it('returns null without an assistant line or a record', () => {
    expect(partialReport([], { startTime: FIRST_MS + SLACK_MS + 1 })).toBe(null)
    expect(partialReport(lines, null)).toBe(null)
  })
})
