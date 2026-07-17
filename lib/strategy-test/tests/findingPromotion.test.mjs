// lib/strategy-test/tests/findingPromotion.test.mjs
import { describe, it, expect } from 'vitest'
import {
  normalizeText,
  fingerprint,
  containsSecret,
  containsRunId,
  evaluateFinding,
} from '../findingPromotion.mjs'

const baseFinding = () => ({
  captured_at: '2026-04-23T10:42:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'manual run',
  finding: 'Qualification tab uses Allow element import.',
  snippet: 'click(x,y)',
  why: 'label differs',
})

describe('normalizeText', () => {
  it('lowercases, strips fences, collapses whitespace', () => {
    const input = 'Header\n\n```ts\nconst x = 1\n```\n\nLine\twith\ttabs'
    expect(normalizeText(input)).toBe('header const x = 1 line with tabs')
  })

  it('strips tilde fences of 3+', () => {
    expect(normalizeText('~~~\nabc\n~~~')).toBe('abc')
  })

  it('returns empty for null-like inputs', () => {
    expect(normalizeText('')).toBe('')
    expect(normalizeText(null)).toBe('')
  })
})

describe('fingerprint', () => {
  it('concatenates finding and snippet normalized', () => {
    expect(fingerprint({ finding: 'A B', snippet: '```\nC\n```' })).toBe('a b c')
  })
})

describe('containsSecret', () => {
  it.each([
    'Bearer abc.def',
    'Set-Cookie: JSESSIONID=abc',
    'JSESSIONID=abc',
    'sessionid=abc',
    'token eyJhbGci',
  ])('flags %s', (text) => {
    expect(containsSecret(text)).toBe(true)
  })

  it('ignores benign text', () => {
    expect(containsSecret('click(x,y)')).toBe(false)
  })
})

describe('containsRunId', () => {
  it('treats short run ids as whole tokens only', () => {
    expect(containsRunId('short run', 'short')).toBe(true)
    expect(containsRunId('shortest', 'short')).toBe(false)
  })

  it('treats long run ids as substrings', () => {
    expect(containsRunId('longerthan8chars-inside', 'longerthan8')).toBe(true)
  })
})

describe('evaluateFinding gates', () => {
  it('promotes a durable, actionable, scoped, non-obvious finding', () => {
    expect(evaluateFinding({ finding: baseFinding(), runId: 'run-1234', destinationContent: null }))
      .toEqual({ promotable: true })
  })

  it('rejects stale type as not_durable', () => {
    const f = { ...baseFinding(), type: 'stale' }
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: null }))
      .toEqual({ promotable: false, reason: 'not_durable' })
  })

  // The executor prompt (scenarioRunner.mjs) teaches `"type": "selector | workflow
  // | api | trap"`. Every type it teaches must be promotable, or executors are told
  // to capture findings the gate silently discards — BCIN-8324 lost all 58 traps
  // that way.
  it('accepts trap type — taught to executors, so it must be durable', () => {
    const f = { ...baseFinding(), type: 'trap' }
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: null }))
      .toEqual({ promotable: true })
  })

  it('every type taught in the executor prompt is durable', () => {
    for (const type of ['selector', 'workflow', 'api', 'trap']) {
      const f = { ...baseFinding(), type }
      expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: null }).promotable)
        .toBe(true)
    }
  })

  it('rejects finding with a bearer token', () => {
    const f = { ...baseFinding(), evidence: 'Bearer zzz' }
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: null }).reason)
      .toBe('not_durable')
  })

  it('rejects when run_id appears in evidence (long id, substring)', () => {
    const f = { ...baseFinding(), evidence: 'seen in run-12345678 output' }
    expect(evaluateFinding({ finding: f, runId: 'run-12345678', destinationContent: null }).reason)
      .toBe('not_durable')
  })

  it('rejects not_non_obvious when content already present', () => {
    const f = baseFinding()
    const existing = `${f.finding} ${f.snippet}`
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: existing }).reason)
      .toBe('not_non_obvious')
  })

  it('passes non_obvious when destination is null', () => {
    expect(evaluateFinding({ finding: baseFinding(), runId: 'run-1234', destinationContent: null }).promotable)
      .toBe(true)
  })

  it('gate order is durable → actionable → scoped → non_obvious', () => {
    // Stale + empty snippet: expect durable (first) to fire, not actionable.
    const f = { ...baseFinding(), type: 'stale', snippet: ' ' }
    expect(evaluateFinding({ finding: f, runId: 'r', destinationContent: null }).reason).toBe('not_durable')
  })
})
