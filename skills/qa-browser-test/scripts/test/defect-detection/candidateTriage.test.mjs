// skills/qa-browser-test/scripts/test/defect-detection/candidateTriage.test.mjs
// The middle segment of C3: an executor's defect_candidates[] -> dedupeSignals /
// applyAllowlist / classifyIntermittency -> product-defect records the Stage-9 triage
// pass already knows how to read.
import { describe, it, expect } from 'vitest'
import { triageScenarioCandidates, candidateToDefect } from '../../lib/defect-detection/candidateTriage.mjs'
import { validateProductDefect } from '../../lib/defect-detection/productDefect.mjs'
import { signalKey } from '../../lib/defect-detection/errorSignal.mjs'

const net = (url, status, ts = 1) => ({ channel: 'network', level: 'error', url, status, message: 'Not Found', ts })
const con = (message, ts = 1) => ({ channel: 'console', level: 'error', url: '', status: null, message, ts })

describe('triageScenarioCandidates', () => {
  it('collapses one failure reported by both channels into a single candidate', () => {
    const consoleSide = { channel: 'console', level: 'error', url: 'https://h/x.js', status: 404, message: 'Failed', ts: 1 }
    const networkSide = net('https://h/x.js', 404, 2)
    const { candidates } = triageScenarioCandidates({ perAttemptSignals: [[consoleSide, networkSide]] })
    expect(candidates.length).toBe(1)
    expect(candidates[0].occurrences).toBe(2)
    expect([...candidates[0].channels].sort()).toEqual(['console', 'network'])
  })

  it('suppresses only what an allowlist rule matches and reports what it suppressed', () => {
    const { candidates, suppressed } = triageScenarioCandidates({
      perAttemptSignals: [[net('https://h/known.js', 404), net('https://h/real.js', 404)]],
      allowlist: [{ urlPattern: 'known.js' }],
    })
    expect(candidates.map((c) => c.signal.url)).toEqual(['https://h/real.js'])
    expect(suppressed.length).toBe(1)
  })

  it('classifies a signal seen in every attempt as stable and one seen in some as intermittent', () => {
    const { candidates } = triageScenarioCandidates({
      perAttemptSignals: [
        [net('https://h/always.js', 404), con('TypeError: flaky')],
        [net('https://h/always.js', 404)],
      ],
    })
    const byKey = new Map(candidates.map((c) => [signalKey(c.signal), c]))
    const always = byKey.get(signalKey(net('https://h/always.js', 404)))
    const flaky = byKey.get(signalKey(con('TypeError: flaky')))
    expect(always.stable).toBe(true)
    expect(always.confidence).toBe(1)
    expect(flaky.stable).toBe(false)
    expect(flaky.confidence).toBe(0.5)
    expect(flaky.attempts).toBe(2)
  })

  it('returns nothing at all for a scenario that emitted no candidates', () => {
    expect(triageScenarioCandidates({ perAttemptSignals: [[], []] }).candidates).toEqual([])
    expect(triageScenarioCandidates({ perAttemptSignals: [] }).candidates).toEqual([])
  })

  it('deduplicates deterministically regardless of raw candidate order', () => {
    const consoleSide = { channel: 'console', level: 'error', url: 'https://h/x.js', status: 404, message: 'Failed', ts: 1 }
    const networkSide = net('https://h/x.js', 404, 1)
    const other = net('https://h/y.js', 500, 2)
    const simplify = ({ candidates }) => candidates.map((candidate) => ({
      signal: candidate.signal,
      occurrences: candidate.occurrences,
      channels: [...candidate.channels],
    }))

    const forward = simplify(triageScenarioCandidates({ perAttemptSignals: [[consoleSide, networkSide, other]] }))
    const reverse = simplify(triageScenarioCandidates({ perAttemptSignals: [[other, networkSide, consoleSide]] }))
    expect(reverse).toEqual(forward)
  })

  it('chooses the numerically earliest timestamp when values have different digit lengths', () => {
    const later = { channel: 'console', level: 'error', url: 'https://h/x.js', status: 404, message: 'Later', ts: 10 }
    const earlier = { channel: 'network', level: 'error', url: 'https://h/x.js', status: 404, message: 'Earlier', ts: 2 }

    const { candidates } = triageScenarioCandidates({ perAttemptSignals: [[later, earlier]] })

    expect(candidates[0].signal).toMatchObject({ channel: 'network', message: 'Earlier', ts: 2 })
  })

  it('counts raw, allowlisted, deduplicated and surviving candidates separately', () => {
    const result = triageScenarioCandidates({
      perAttemptSignals: [[
        net('https://h/known.js', 404),
        net('https://h/duplicate.js', 404, 1),
        net('https://h/duplicate.js', 404, 2),
        net('https://h/survives.js', 500),
      ]],
      allowlist: [{ urlPattern: 'known.js' }],
    })
    expect(result.counts).toEqual({
      raw: 4,
      allowlisted: 1,
      deduplicated: 1,
      surviving: 2,
    })
  })
})

describe('candidateToDefect', () => {
  const candidate = {
    signal: net('https://h/mstr-vi-react-105.js', 404, 7),
    occurrences: 2, channels: new Set(['console', 'network']),
    attempts: 1, reproductions: 1, confidence: 1, stable: true,
  }
  const defect = candidateToDefect({ scenarioId: 'scenario-01', candidate, detectedAt: '2026-07-31T00:00:00.000Z' })

  it('produces a record the product-defect validator accepts', () => {
    expect(() => validateProductDefect(defect)).not.toThrow()
  })

  it('carries the CHANNEL as the defect source — the one fact C3 exists to record', () => {
    expect(defect.source).toBe('network')
    expect(defect.evidence.channels).toEqual(['console', 'network'])
  })

  it('keeps the url, the status and the occurrence tally as evidence', () => {
    expect(defect.evidence.url).toBe('https://h/mstr-vi-react-105.js')
    expect(defect.evidence.status).toBe(404)
    expect(defect.evidence.occurrences).toBe(2)
  })

  it('fingerprints on the signal, so the same failure in two scenarios collapses at Stage 9', () => {
    const other = candidateToDefect({ scenarioId: 'scenario-09', candidate, detectedAt: '2026-07-31T01:00:00.000Z' })
    expect(other.fingerprint).toBe(defect.fingerprint)
  })

  it('rates an error-level signal high and a warning low', () => {
    expect(defect.severity).toBe('high')
    const warn = candidateToDefect({
      scenarioId: 'scenario-01',
      candidate: { ...candidate, signal: { ...candidate.signal, level: 'warning' } },
      detectedAt: '2026-07-31T00:00:00.000Z',
    })
    expect(warn.severity).toBe('low')
  })

  it('marks a sub-unanimous signal intermittent and carries its confidence', () => {
    const flaky = candidateToDefect({
      scenarioId: 'scenario-01',
      candidate: { ...candidate, attempts: 3, reproductions: 1, confidence: 1 / 3, stable: false },
      detectedAt: '2026-07-31T00:00:00.000Z',
    })
    expect(flaky.intermittent).toBe(true)
    expect(flaky.confidence).toBeCloseTo(1 / 3)
    expect(() => validateProductDefect(flaky)).not.toThrow()
  })
})
