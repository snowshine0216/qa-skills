// skills/qa-browser-test/scripts/test/errorChannel.test.mjs
import { describe, it, expect } from 'vitest'
import { dedupeSignals, applyAllowlist, classifyIntermittency, serializeDedupedSignal } from '../../lib/defect-detection/errorChannel.mjs'

const netErr = { channel: 'network', level: 'error', url: 'https://h/api/x', status: 500, message: 'boom', ts: 5 }
const consoleEcho = { channel: 'console', level: 'error', url: 'https://h/api/x', status: 500, message: 'Failed to load 500', ts: 6 }
const jsErr = { channel: 'console', level: 'error', url: '', status: null, message: 'AG.getFilterType is not a function', ts: 7 }

describe('dedupeSignals', () => {
  it('collapses the same failure seen in console and network into one, tallying channels', () => {
    const out = dedupeSignals([netErr, consoleEcho, jsErr])
    expect(out).toHaveLength(2)
    const collapsed = out.find((s) => s.url === 'https://h/api/x')
    expect(collapsed.occurrences).toBe(2)
    expect([...collapsed.channels].sort()).toEqual(['console', 'network'])
  })

  it('keeps the earliest ts as the representative', () => {
    const [first] = dedupeSignals([{ ...netErr, ts: 9 }, { ...netErr, ts: 2 }])
    expect(first.ts).toBe(2)
  })
})

describe('applyAllowlist', () => {
  const allow = [
    { id: 'telemetry', urlPattern: '/telemetry/', reason: 'known analytics beacon' },
  ]

  it('suppresses a matching signal and logs the matched rule + raw signal', () => {
    const beacon = { channel: 'network', level: 'error', url: 'https://h/telemetry/collect', status: 503, message: 'x', ts: 1 }
    const { kept, suppressed } = applyAllowlist([beacon, jsErr], allow)
    expect(kept).toHaveLength(1)
    expect(kept[0].message).toContain('AG.getFilterType')
    expect(suppressed).toHaveLength(1)
    expect(suppressed[0].rule.id).toBe('telemetry')
    expect(suppressed[0].signal.url).toContain('/telemetry/')
  })

  it('keeps unknown signals (unknown is never suppressed)', () => {
    const { kept, suppressed } = applyAllowlist([jsErr], allow)
    expect(kept).toHaveLength(1)
    expect(suppressed).toHaveLength(0)
  })

  it('keeps signals when a rule has an invalid regex (no crash, unknown→kept)', () => {
    const badAllow = [{ id: 'bad', messagePattern: '[unclosed', reason: 'typo' }]
    const { kept, suppressed } = applyAllowlist([jsErr], badAllow)
    expect(kept).toHaveLength(1)
    expect(suppressed).toHaveLength(0)
  })
})
describe('classifyIntermittency', () => {
  const mk = (url) => ({ channel: 'network', level: 'error', url, status: 500, message: 'x', ts: 1 })

  it('marks a failure seen in every attempt as stable (confidence 1)', () => {
    const out = classifyIntermittency([[mk('https://h/a')], [mk('https://h/a')], [mk('https://h/a')]])
    expect(out).toHaveLength(1)
    expect(out[0].stable).toBe(true)
    expect(out[0].attempts).toBe(3)
    expect(out[0].reproductions).toBe(3)
    expect(out[0].confidence).toBeCloseTo(1)
  })

  it('marks a failure seen in some attempts as an intermittent candidate', () => {
    const out = classifyIntermittency([[mk('https://h/b')], [], [mk('https://h/b')]])
    expect(out).toHaveLength(1)
    expect(out[0].stable).toBe(false)
    expect(out[0].reproductions).toBe(2)
    expect(out[0].attempts).toBe(3)
    expect(out[0].confidence).toBeCloseTo(2 / 3)
  })

  it('returns nothing when no attempt produced a signal', () => {
    expect(classifyIntermittency([[], [], []])).toEqual([])
  })
})

describe('serializeDedupedSignal (nit #5)', () => {
  it('converts the channels Set to an array so JSON.stringify keeps cross-channel evidence', () => {
    const [collapsed] = dedupeSignals([netErr, consoleEcho]) // both share req key -> one entry, 2 channels
    expect(collapsed.channels instanceof Set).toBe(true)
    const serial = serializeDedupedSignal(collapsed)
    expect(Array.isArray(serial.channels)).toBe(true)
    expect(serial.channels.sort()).toEqual(['console', 'network'])
    const roundTripped = JSON.parse(JSON.stringify(serial))
    expect(roundTripped.channels.sort()).toEqual(['console', 'network'])
  })

  it('returns a new object and leaves a signal without a channels Set unchanged', () => {
    const plain = { channel: 'console', message: 'x', occurrences: 1 }
    const out = serializeDedupedSignal(plain)
    expect(out).not.toBe(plain)
    expect(out.channels).toBeUndefined()
  })
})
