import { describe, it, expect } from 'vitest'
import {
  MAX_TRANSIENT_RETRIES,
  MAX_ASSERTION_CONFIRMATIONS,
  classifyRetry,
  retriesRemaining,
  shouldRetryCheck,
  resolveAssertionOutcome,
} from '../../lib/coverage-contract/retryClassifier.mjs'

describe('classifyRetry', () => {
  it('classifies a "no healthy upstream" Envoy/Istio error as transient', () => {
    expect(classifyRetry(new Error('no healthy upstream'))).toBe('transient')
  })

  it('classifies a timeout error as transient', () => {
    expect(classifyRetry({ message: 'Navigation timeout of 30000 ms exceeded' })).toBe('transient')
  })

  it('classifies a 500 upstream error as transient', () => {
    expect(classifyRetry('request failed with status 500')).toBe('transient')
  })

  it('classifies an assertion mismatch as assertion', () => {
    expect(classifyRetry(new Error('expected column header "Revenue" but found "Amount"'))).toBe('assertion')
  })

  it('classifies an unknown/generic error as assertion (never defaults to transient)', () => {
    expect(classifyRetry(new Error('unexpected widget state'))).toBe('assertion')
  })

  it('classifies a null/undefined error as assertion (fail closed, not endlessly retried)', () => {
    expect(classifyRetry(null)).toBe('assertion')
    expect(classifyRetry(undefined)).toBe('assertion')
  })
})

describe('retriesRemaining / shouldRetryCheck — bounded caps', () => {
  it('transient errors get at most 2 immediate retries after the initial attempt', () => {
    expect(MAX_TRANSIENT_RETRIES).toBe(2)
    expect(retriesRemaining('transient', 1, 3)).toBe(2) // after attempt 1: 2 more allowed
    expect(retriesRemaining('transient', 2, 3)).toBe(1)
    expect(retriesRemaining('transient', 3, 3)).toBe(0)
    expect(shouldRetryCheck({ classification: 'transient', attemptsSoFar: 3, maxSpawnAttempts: 3 })).toBe(false)
  })

  it('assertion mismatches get exactly 1 clean-baseline confirmation after the initial attempt', () => {
    expect(MAX_ASSERTION_CONFIRMATIONS).toBe(1)
    expect(retriesRemaining('assertion', 1, 3)).toBe(1)
    expect(retriesRemaining('assertion', 2, 3)).toBe(0)
    expect(shouldRetryCheck({ classification: 'assertion', attemptsSoFar: 2, maxSpawnAttempts: 3 })).toBe(false)
  })

  it('total dispatch attempts never exceed the caller-supplied maxSpawnAttempts (e.g. 3), even for transient', () => {
    // A transient classification alone would allow attempt 4 (1 initial + 2 retries + ... ),
    // but a global ceiling of 3 must win — it is the tighter of the two caps.
    expect(retriesRemaining('transient', 3, 3)).toBe(0)
    expect(shouldRetryCheck({ classification: 'transient', attemptsSoFar: 3, maxSpawnAttempts: 3 })).toBe(false)
  })

  it('retriesRemaining never goes negative', () => {
    expect(retriesRemaining('assertion', 10, 3)).toBe(0)
  })
})

describe('resolveAssertionOutcome — never silently passes', () => {
  it('two consistent failures resolve to fail', () => {
    expect(resolveAssertionOutcome('fail', 'fail')).toBe('fail')
  })

  it('a fail followed by a clean-baseline pass resolves to flaky, NOT pass', () => {
    expect(resolveAssertionOutcome('fail', 'pass')).toBe('flaky')
  })

  it('a pass followed by a fail also resolves to flaky', () => {
    expect(resolveAssertionOutcome('pass', 'fail')).toBe('flaky')
  })
})
