// lib/strategy-test/tests/findingPromotion.test.mjs
import { describe, it, expect } from 'vitest'
import {
  normalizeText,
  fingerprint,
  containsSecret,
  containsRunId,
  scrubRunId,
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

// The durable gate rejects a finding whose free text carries the one-off run_id
// (spec: "Operational gate rules in v1" — `finding`, `snippet`, `why`, `evidence`).
// That rule is deliberate and stays: a promoted doc must carry no one-off identifier.
// But executors are told to cite evidence, and evidence names the run — so on a real
// run the rule discarded 139/147 findings, 123 of which carried the run_id ONLY in
// `evidence` while the claim itself was durable. scrubRunId resolves that without
// weakening the gate: strip the identifier first, and the surviving text genuinely
// satisfies the rule rather than being excused from it.
describe('scrubRunId', () => {
  it('removes a long run_id from every free-text field', () => {
    const f = {
      ...baseFinding(),
      finding: 'BCIN-8337 grid drops the header',
      snippet: 'click("#x") // seen on BCIN-8337',
      why: 'BCIN-8337 lanes hit it',
      evidence: 'On BCIN-8337 the modal reopened',
    }
    const s = scrubRunId(f, 'BCIN-8337')
    for (const field of ['finding', 'snippet', 'why', 'evidence']) {
      expect(s[field]).not.toMatch(/BCIN-8337/i)
    }
  })

  it('is case-insensitive', () => {
    const f = { ...baseFinding(), evidence: 'seen on bcin-8337 and BCIN-8337' }
    expect(scrubRunId(f, 'BCIN-8337').evidence).not.toMatch(/bcin-8337/i)
  })

  // The whole point: after scrubbing, the durable gate must actually pass.
  it('makes an evidence-only run_id mention promotable', () => {
    const f = { ...baseFinding(), evidence: 'reproduced on run-12345678 twice' }
    expect(evaluateFinding({ finding: f, runId: 'run-12345678', destinationContent: null }).reason)
      .toBe('not_durable')
    expect(evaluateFinding({ finding: scrubRunId(f, 'run-12345678'), runId: 'run-12345678', destinationContent: null }).promotable)
      .toBe(true)
  })

  // Scrubbing must not launder a claim that is itself run-scoped into a durable one
  // by accident — it removes the identifier, it does not make junk durable. A secret
  // still fails, because scrubbing only targets the run_id.
  it('does not rescue a finding carrying a secret', () => {
    const f = { ...baseFinding(), evidence: 'Bearer zzz on run-12345678' }
    expect(evaluateFinding({ finding: scrubRunId(f, 'run-12345678'), runId: 'run-12345678', destinationContent: null }).reason)
      .toBe('not_durable')
  })

  it('mirrors containsRunId token semantics for a SHORT run_id — no mid-word mangling', () => {
    // containsRunId only rejects a <8-char id as a whole token, so scrubbing must not
    // butcher a word that merely contains it (e.g. run_id "r1" inside "gr1d").
    const f = { ...baseFinding(), evidence: 'the gr1d and r1 both appear' }
    const s = scrubRunId(f, 'r1')
    expect(s.evidence).toMatch(/gr1d/)
    expect(containsRunId(s.evidence, 'r1')).toBe(false)
  })

  it('leaves non-text fields and finding_id untouched', () => {
    const f = { ...baseFinding(), finding_id: 'abc123', type: 'selector', evidence: 'on BCIN-8337' }
    const s = scrubRunId(f, 'BCIN-8337')
    expect(s.finding_id).toBe('abc123')
    expect(s.type).toBe('selector')
    expect(s.proposed_destination).toBe(f.proposed_destination)
  })

  it('is a no-op when the run_id does not appear', () => {
    const f = baseFinding()
    expect(scrubRunId(f, 'BCIN-8337')).toEqual(f)
  })

  it('tolerates a missing/blank run_id and absent optional fields', () => {
    const f = { ...baseFinding(), why: undefined }
    expect(() => scrubRunId(f, '')).not.toThrow()
    expect(() => scrubRunId(f, undefined)).not.toThrow()
    expect(scrubRunId(f, '')).toEqual(f)
  })
})
