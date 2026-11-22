import { describe, expect, it } from 'vitest'
import { firstTimestamp, namedRunDirs } from '../../../lib/readers/usage/runCostTranscript.mjs'

const user = (content, timestamp = '2026-11-20T01:00:00.000Z') => JSON.stringify({ type: 'user', timestamp, message: { role: 'user', content } })
const R1 = 'defect-verify/BCIN-1/r1'
const R10 = 'defect-verify/BCIN-1/r10'

describe('namedRunDirs', () => {
  it('names the run folders the first user message holds, as whole path segments', () => {
    const lines = [user(`Confirm in /main/output/${R10}/ now`)]
    expect(namedRunDirs(lines, [R1, R10])).toEqual([R10])
  })

  it('reads text parts of an array content and ignores later user messages', () => {
    const lines = ['not json', user([{ type: 'text', text: `run dir output/${R1}` }]), user(`also ${R10}`)]
    expect(namedRunDirs(lines, [R1, R10])).toEqual([R1])
  })

  it('no user message names nothing', () => {
    expect(namedRunDirs([JSON.stringify({ type: 'assistant' })], [R1])).toEqual([])
  })
})

describe('firstTimestamp', () => {
  it('is the first line with a timestamp, else null', () => {
    expect(firstTimestamp(['{"type":"x"}', user('hi', '2026-11-20T02:00:00.000Z'), user('later', '2026-11-20T03:00:00.000Z')])).toBe('2026-11-20T02:00:00.000Z')
    expect(firstTimestamp(['nope'])).toBeNull()
  })
})
