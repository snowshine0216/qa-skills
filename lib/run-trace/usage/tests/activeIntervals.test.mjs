import { describe, it, expect } from 'vitest'
import { activeMsOf, parseActiveIntervals } from '../activeIntervals.mjs'

const at = (s) => `2026-11-22T01:00:${String(s).padStart(2, '0')}.000Z`
const human = (s, text = 'please verify') => JSON.stringify({ type: 'user', timestamp: at(s), message: { role: 'user', content: text } })
const humanParts = (s) => JSON.stringify({ type: 'user', timestamp: at(s), message: { role: 'user', content: [{ type: 'text', text: 'a secret prompt' }] } })
const assistant = (s, content = [{ type: 'text', text: 'secret answer' }]) => JSON.stringify({ type: 'assistant', timestamp: at(s), message: { id: `m${s}`, content } })
const toolUse = (s, id, name = 'Bash') => assistant(s, [{ type: 'tool_use', id, name, input: { command: 'secret' } }])
const synthetic = (s) => JSON.stringify({ type: 'assistant', timestamp: at(s), message: { id: `s${s}`, model: '<synthetic>', content: [{ type: 'text', text: 'No response requested.' }] } })
const toolResult = (s, id) => JSON.stringify({ type: 'user', timestamp: at(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'secret output' }] } })
const system = (s) => JSON.stringify({ type: 'system', timestamp: at(s), subtype: 'turn_duration' })

describe('parseActiveIntervals', () => {
  it('counts model time from the previous record to each assistant line', () => {
    expect(parseActiveIntervals([human(0), assistant(4), assistant(5)])).toEqual([
      { ts: at(4), ms: 4000 }, { ts: at(5), ms: 1000 },
    ])
  })

  it('counts tool time from the tool_use to its tool_result', () => {
    expect(parseActiveIntervals([human(0), toolUse(2, 't1'), toolResult(9, 't1'), assistant(12)])).toEqual([
      { ts: at(2), ms: 2000 }, { ts: at(9), ms: 7000 }, { ts: at(12), ms: 3000 },
    ])
  })

  it('leaves out time that ends in a human prompt: waiting on a person', () => {
    const lines = [human(0), assistant(3), human(40), humanParts(50), assistant(52)]
    expect(activeMsOf(parseActiveIntervals(lines))).toBe(3000 + 2000)
  })

  it('leaves out a tool that waits on a person (AskUserQuestion, ExitPlanMode)', () => {
    const lines = [human(0), toolUse(1, 'q', 'AskUserQuestion'), toolResult(50, 'q'), toolUse(51, 'p', 'ExitPlanMode'), toolResult(57, 'p'), assistant(58)]
    expect(activeMsOf(parseActiveIntervals(lines))).toBe(1000 + 1000 + 1000)
  })

  it('leaves out a synthetic assistant line: no model ran', () => {
    expect(parseActiveIntervals([assistant(0), synthetic(40), assistant(42)])).toEqual([{ ts: at(42), ms: 2000 }])
  })

  it('never double counts parallel tool calls', () => {
    const lines = [human(0), toolUse(1, 'a'), toolUse(2, 'b'), toolResult(6, 'a'), toolResult(8, 'b'), assistant(10)]
    expect(activeMsOf(parseActiveIntervals(lines))).toBe(10000)
  })

  it('skips other record kinds and lines without a timestamp, so a tool span with progress stays whole', () => {
    const lines = [human(0), toolUse(1, 't'), system(3), '{"type":"assistant"}', 'not json', toolResult(7, 't'), system(30)]
    expect(parseActiveIntervals(lines)).toEqual([{ ts: at(1), ms: 1000 }, { ts: at(7), ms: 6000 }])
  })

  it('returns only timestamps and numbers: never message text', () => {
    const lines = [human(0), toolUse(1, 't'), toolResult(2, 't'), assistant(3)]
    expect(JSON.stringify(parseActiveIntervals(lines))).not.toContain('secret')
  })

  it('treats a first record and an out-of-order timestamp as no interval', () => {
    expect(parseActiveIntervals([assistant(5)])).toEqual([])
    expect(parseActiveIntervals([human(5), assistant(3)])).toEqual([])
  })
})
