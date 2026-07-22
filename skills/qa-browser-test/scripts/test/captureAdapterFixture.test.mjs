// skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs
// The Amendment-A "verifiable bar": replay the committed REAL playwright-cli trace
// through normalizeCapture -> dedupeSignals and assert the CORRECTED collapse
// (3 request-keyed signals, not the naive 1). Fixture is a JSON *string* (double-encoded).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { parseStructuredCapture, normalizeCapture } from '../lib/defect-detection/captureAdapter.mjs'
import { dedupeSignals } from '../lib/defect-detection/errorChannel.mjs'
import { signalKey } from '../lib/defect-detection/errorSignal.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = resolve(
  HERE,
  '../../../../docs/2026-06-10-qa-browser-defect-detection/verification/fixtures/structured-capture.json',
)

describe('captureAdapter against the committed real-trace fixture', () => {
  const raw = readFileSync(FIXTURE, 'utf8')
  const capture = parseStructuredCapture(raw)
  const signals = normalizeCapture(capture)

  it('parses the double-encoded fixture into console+network arrays', () => {
    expect(Array.isArray(capture.consoleEvents)).toBe(true)
    expect(Array.isArray(capture.networkEvents)).toBe(true)
    expect(capture.consoleEvents.length).toBe(9)
    expect(capture.networkEvents.length).toBe(4)
  })

  it('produces 9 signals: 6 console (2 JS msgs + 3 user echoes + 1 pageerror) + 3 network failures', () => {
    // Dropped by Amendment A: the three "Failed to load resource" echoes (consoleEvents had 9,
    // 3 are resource echoes -> 6 console signals survive). Filtered: the 200 success network event.
    expect(signals).toHaveLength(9)
    const networkSigs = signals.filter((s) => s.channel === 'network')
    expect(networkSigs).toHaveLength(3)
    expect(networkSigs.map((s) => s.status)).toEqual(expect.arrayContaining([404, 500, null]))
    // No console signal carries the "Failed to load resource" prose (echoes dropped).
    expect(signals.some((s) => /Failed to load resource/i.test(s.message))).toBe(false)
    // No network signal for the 200 success.
    expect(networkSigs.some((s) => s.status === 200)).toBe(false)
  })

  it('CORRECTED cross-channel collapse: the 3 HTTP-failure requests collapse to their req: keys (not the naive 1)', () => {
    const deduped = dedupeSignals(signals)
    const reqKeys = deduped.map(signalKey).filter((k) => k.startsWith('req:'))
    // The three request FAILURES collapse cross-channel to exactly these keys
    // (the verdict's "collapsed keys = 3", vs the naive adapter's 1):
    expect(reqKeys.some((k) => k.includes('/dead') && k.endsWith(':na'))).toBe(true)
    expect(reqKeys.some((k) => k.includes('/api/missing') && k.endsWith(':404'))).toBe(true)
    expect(reqKeys.some((k) => k.includes('/api/boom') && k.endsWith(':500'))).toBe(true)
    // Plus ONE extra page-URL req: key from the user-authored console echoes
    // ("request failed: ... returned 404/500" key off the PAGE url, status null) — the verdict
    // (Q2) says these "remain distinct signals — correct and expected". So total req: keys = 4,
    // of which the 3 above are the cross-channel-collapsed HTTP failures.
    expect(reqKeys).toHaveLength(4)
    const pageEchoKey = reqKeys.find(
      (k) => !k.includes('/dead') && !k.includes('/api/missing') && !k.includes('/api/boom'),
    )
    expect(pageEchoKey).toMatch(/^req:http:\/\/127\.0\.0\.1:8791:na$/)
  })
})
