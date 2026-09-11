import { describe, expect, it } from 'vitest'
import { computeFingerprint } from '../../lib/defect-detection/defectFingerprint.mjs'
import {
  correlationsFromResult,
  hasSuccessfulFallbackCorrelation,
  partitionByFallbackSuppression,
} from '../../lib/defect-detection/fallbackSuppression.mjs'

const net = (url, status, ts = 1) => ({
  channel: 'network', level: 'error', url, status, message: 'failed', ts,
})

const fingerprintOf = (signal) => computeFingerprint({ source: signal.channel, signal })

const candidate = (signal, extra = {}) => ({
  signal,
  fingerprint: fingerprintOf(signal),
  unitId: extra.unitId ?? 'scenario-01',
  attemptId: extra.attemptId,
  attemptIds: extra.attemptIds ?? (extra.attemptId == null ? [] : [extra.attemptId]),
})

describe('hasSuccessfulFallbackCorrelation', () => {
  const bundle404 = net('https://env/static/chunk-app.js', 404)
  const fingerprint = fingerprintOf(bundle404)
  const correlation = {
    fingerprint,
    unitId: 'scenario-01',
    attemptId: 1,
    kind: 'fallback_succeeded',
  }

  it('is true only for an exact fingerprint on the same unit and attempt', () => {
    expect(hasSuccessfulFallbackCorrelation({
      fingerprint, unitId: 'scenario-01', attemptId: 1, correlations: [correlation],
    })).toBe(true)
  })

  it('is false when the fingerprint differs even if a fallback succeeded', () => {
    expect(hasSuccessfulFallbackCorrelation({
      fingerprint: fingerprintOf(net('https://env/static/other.js', 404)),
      unitId: 'scenario-01',
      attemptId: 1,
      correlations: [correlation],
    })).toBe(false)
  })

  it('is false when the same fingerprint is correlated on a different unit or attempt', () => {
    expect(hasSuccessfulFallbackCorrelation({
      fingerprint, unitId: 'scenario-02', attemptId: 1, correlations: [correlation],
    })).toBe(false)
    expect(hasSuccessfulFallbackCorrelation({
      fingerprint, unitId: 'scenario-01', attemptId: 2, correlations: [correlation],
    })).toBe(false)
  })
})

describe('partitionByFallbackSuppression', () => {
  it('leaves unmatched 401, 503, and bundle failures surviving', () => {
    const candidates = [
      candidate(net('https://env/api/session', 401), { attemptId: 1 }),
      candidate(net('https://env/api/model', 503), { attemptId: 1 }),
      candidate(net('https://env/static/chunk-app.js', 404), { attemptId: 1 }),
    ]

    const { surviving, suppressed } = partitionByFallbackSuppression(candidates, [])

    expect(suppressed).toEqual([])
    expect(surviving.map((item) => item.signal.status)).toEqual([401, 503, 404])
  })

  it('suppresses only when every contributing attempt recorded a successful fallback for that fingerprint', () => {
    const signal = net('https://env/static/chunk-app.js', 404)
    const fingerprint = fingerprintOf(signal)
    const withFallback = candidate(signal, { attemptIds: [1] })
    const correlations = [{
      fingerprint, unitId: 'scenario-01', attemptId: 1, kind: 'fallback_succeeded',
    }]

    const suppressed = partitionByFallbackSuppression([withFallback], correlations)
    expect(suppressed.surviving).toEqual([])
    expect(suppressed.suppressed).toEqual([withFallback])

    const twoAttempts = candidate(signal, { attemptIds: [1, 2] })
    const partial = partitionByFallbackSuppression([twoAttempts], correlations)
    expect(partial.surviving).toEqual([twoAttempts])
    expect(partial.suppressed).toEqual([])
  })

  it('accepts a successful subsequent operation as the correlation kind', () => {
    const signal = net('https://env/static/chunk-app.js', 404)
    const fingerprint = fingerprintOf(signal)
    const item = candidate(signal, { attemptId: 1 })
    const { surviving, suppressed } = partitionByFallbackSuppression([item], [{
      fingerprint, unitId: 'scenario-01', attemptId: 1, kind: 'subsequent_operation_succeeded',
    }])
    expect(surviving).toEqual([])
    expect(suppressed).toEqual([item])
  })

  it('does not invent MIME-refusal or type=55 blanket suppression', () => {
    const mime = candidate({
      channel: 'console', level: 'error', url: 'https://env/static/mstr-vi-react-200.js',
      status: null, message: 'Refused to execute script because MIME type', ts: 1,
    }, { attemptId: 1 })
    const typeQuery = candidate(net('https://env/api/report?type=12', 404), { attemptId: 1 })
    const { surviving, suppressed } = partitionByFallbackSuppression([mime, typeQuery], [])
    expect(suppressed).toEqual([])
    expect(surviving).toEqual([mime, typeQuery])
  })
})

describe('correlationsFromResult', () => {
  it('reads successful_fallbacks and successful_operations from the same unit attempt', () => {
    const signal = net('https://env/static/chunk-app.js', 404)
    const fingerprint = fingerprintOf(signal)
    const result = {
      successful_fallbacks: [{ fingerprint, kind: 'fallback_succeeded' }],
      successful_operations: [{
        signal, outcome: 'subsequent_operation_succeeded',
      }],
    }

    expect(correlationsFromResult(result, { unitId: 'scenario-01', attemptId: 1 })).toEqual([
      { fingerprint, unitId: 'scenario-01', attemptId: 1, kind: 'fallback_succeeded' },
      { fingerprint, unitId: 'scenario-01', attemptId: 1, kind: 'subsequent_operation_succeeded' },
    ])
  })
})
