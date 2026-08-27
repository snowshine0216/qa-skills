// lib/strategy-test/tests/findingPromotion.test.mjs
import { describe, it, expect } from 'vitest'
import {
  normalizeText,
  fingerprint,
  containsSecret,
  containsRunId,
  scrubRunId,
  evaluateFinding,
  resolveStaleCorrections,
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

  it.each([
    ['not_actionable', { snippet: ' ' }],
    ['not_scoped', { proposed_destination: 'domain-skills/bi-web/prompt-editor.txt' }],
  ])('retains the %s gate for a closed force-promotion token conjunction', (reason, overrides) => {
    const f = {
      ...baseFinding(),
      finding: 'Intelligence Server is not connected overlay blocks the page.',
      snippet: 'Inspect #loginForm before retrying.',
      ...overrides,
    }
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: null }).reason)
      .toBe(reason)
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

// ---------------------------------------------------------------------------
// resolveStaleCorrections (task 5.2)
// ---------------------------------------------------------------------------

const durable = (id, overrides = {}) => ({
  ...baseFinding(),
  finding_id: id,
  ...overrides,
})

const correction = (id, supersedes, overrides = {}) => ({
  ...baseFinding(),
  finding_id: id,
  type: 'stale',
  supersedes_finding_id: supersedes,
  finding: 'The earlier claim is no longer true.',
  evidence: 'Contradictory observation.',
  ...overrides,
})

describe('resolveStaleCorrections', () => {
  it('suppresses BOTH the correction and the earlier finding it names', () => {
    const earlier = durable('f-1', { captured_at: '2026-04-23T10:00:00Z' })
    const stale = correction('f-2', 'f-1', { captured_at: '2026-04-23T11:00:00Z' })

    const out = resolveStaleCorrections([earlier, stale])

    expect(out.candidates).toEqual([])
    expect(out.suppressedFindingIds).toEqual(expect.arrayContaining(['f-1', 'f-2']))
    expect(out.corrections).toHaveLength(1)
    expect(out.corrections[0]).toMatchObject({ finding_id: 'f-2', supersedes_finding_id: 'f-1' })
    expect(out.invalidCorrections).toEqual([])
  })

  it('leaves unrelated findings eligible for promotion', () => {
    const earlier = durable('f-1')
    const unrelated = durable('f-9', { finding: 'Something else entirely.' })
    const stale = correction('f-2', 'f-1')

    const out = resolveStaleCorrections([earlier, unrelated, stale])

    expect(out.candidates.map((f) => f.finding_id)).toEqual(['f-9'])
    expect(out.suppressedFindingIds).not.toContain('f-9')
  })

  it('marks a correction naming a non-existent finding invalid and suppresses only itself', () => {
    const unrelated = durable('f-9')
    const stale = correction('f-2', 'f-does-not-exist')

    const out = resolveStaleCorrections([unrelated, stale])

    expect(out.corrections).toEqual([])
    expect(out.invalidCorrections).toHaveLength(1)
    expect(out.invalidCorrections[0]).toMatchObject({ finding_id: 'f-2', reason: 'missing_target' })
    expect(out.candidates.map((f) => f.finding_id)).toEqual(['f-9'])
    expect(out.suppressedFindingIds).toEqual(['f-2'])
  })

  it('treats a blank/absent supersedes_finding_id as missing_target', () => {
    const blank = correction('f-2', '   ')
    const absent = correction('f-3', undefined)

    const out = resolveStaleCorrections([durable('f-1'), blank, absent])

    expect(out.invalidCorrections.map((c) => c.reason)).toEqual(['missing_target', 'missing_target'])
    expect(out.candidates.map((f) => f.finding_id)).toEqual(['f-1'])
  })

  it('marks a self-referencing correction invalid', () => {
    const stale = correction('f-2', 'f-2')

    const out = resolveStaleCorrections([durable('f-1'), stale])

    expect(out.invalidCorrections[0]).toMatchObject({ finding_id: 'f-2', reason: 'self_reference' })
    expect(out.corrections).toEqual([])
    expect(out.candidates.map((f) => f.finding_id)).toEqual(['f-1'])
  })

  it('marks a FORWARD reference invalid and leaves the later target promotable', () => {
    // A claim cannot be stale before it is made: the correction precedes its target.
    const stale = correction('f-1', 'f-2')
    const later = durable('f-2')

    const out = resolveStaleCorrections([stale, later])

    expect(out.invalidCorrections[0]).toMatchObject({ finding_id: 'f-1', reason: 'forward_reference' })
    expect(out.candidates.map((f) => f.finding_id)).toEqual(['f-2'])
    expect(out.suppressedFindingIds).toEqual(['f-1'])
  })

  it('marks a duplicate/ambiguous target invalid and promotes NEITHER ambiguous target', () => {
    const dupA = durable('f-dup', { finding: 'Claim A.' })
    const dupB = durable('f-dup', { finding: 'Claim B.' })
    const stale = correction('f-2', 'f-dup')

    const out = resolveStaleCorrections([dupA, dupB, stale])

    expect(out.invalidCorrections[0]).toMatchObject({ finding_id: 'f-2', reason: 'duplicate_target' })
    expect(out.candidates).toEqual([])
    expect(out.suppressedFindingIds).toEqual(expect.arrayContaining(['f-dup', 'f-2']))
  })

  it('never suppresses by text similarity when the relation is invalid', () => {
    // Same prose as the correction, but the correction names nothing resolvable.
    const lookalike = durable('f-1', { finding: 'The earlier claim is no longer true.' })
    const stale = correction('f-2', 'f-missing', { finding: 'The earlier claim is no longer true.' })

    const out = resolveStaleCorrections([lookalike, stale])

    expect(out.candidates.map((f) => f.finding_id)).toEqual(['f-1'])
    expect(out.suppressedFindingIds).toEqual(['f-2'])
  })

  it('sorts corrections by captured_at then finding_id', () => {
    const t1 = durable('a-1', { captured_at: '2026-04-23T09:00:00Z' })
    const t2 = durable('a-2', { captured_at: '2026-04-23T09:00:00Z' })
    const t3 = durable('a-3', { captured_at: '2026-04-23T09:00:00Z' })
    const late = correction('c-late', 'a-1', { captured_at: '2026-04-23T12:00:00Z' })
    const tieB = correction('c-b', 'a-2', { captured_at: '2026-04-23T10:00:00Z' })
    const tieA = correction('c-a', 'a-3', { captured_at: '2026-04-23T10:00:00Z' })

    const out = resolveStaleCorrections([t1, t2, t3, late, tieB, tieA])

    expect(out.corrections.map((c) => c.finding_id)).toEqual(['c-a', 'c-b', 'c-late'])
  })

  it('sorts invalidCorrections deterministically too', () => {
    const b = correction('c-b', 'nope', { captured_at: '2026-04-23T10:00:00Z' })
    const a = correction('c-a', 'nope', { captured_at: '2026-04-23T10:00:00Z' })
    const out = resolveStaleCorrections([b, a])
    expect(out.invalidCorrections.map((c) => c.finding_id)).toEqual(['c-a', 'c-b'])
  })

  it('returns a deeply frozen, immutable structure', () => {
    const out = resolveStaleCorrections([durable('f-1'), correction('f-2', 'f-1')])
    expect(Object.isFrozen(out)).toBe(true)
    expect(Object.isFrozen(out.candidates)).toBe(true)
    expect(Object.isFrozen(out.corrections)).toBe(true)
    expect(Object.isFrozen(out.invalidCorrections)).toBe(true)
    expect(Object.isFrozen(out.suppressedFindingIds)).toBe(true)
    expect(Object.isFrozen(out.corrections[0])).toBe(true)
  })

  it('does not mutate the input array or its findings', () => {
    const earlier = durable('f-1')
    const stale = correction('f-2', 'f-1')
    const input = [earlier, stale]
    const snapshot = JSON.parse(JSON.stringify(input))

    resolveStaleCorrections(input)

    expect(input).toHaveLength(2)
    expect(JSON.parse(JSON.stringify(input))).toEqual(snapshot)
  })

  it('is a no-op for a run with no stale records (back-compat)', () => {
    const findings = [durable('f-1'), durable('f-2')]
    const out = resolveStaleCorrections(findings)
    expect(out.candidates.map((f) => f.finding_id)).toEqual(['f-1', 'f-2'])
    expect(out.corrections).toEqual([])
    expect(out.invalidCorrections).toEqual([])
    expect(out.suppressedFindingIds).toEqual([])
  })

  it('tolerates a non-array input', () => {
    const out = resolveStaleCorrections(undefined)
    expect(out.candidates).toEqual([])
    expect(out.corrections).toEqual([])
  })

  it('carries the review-relevant fields on each correction record', () => {
    const out = resolveStaleCorrections([
      durable('f-1'),
      correction('f-2', 'f-1', { evidence: 'saw the opposite', finding: 'no longer true' }),
    ])
    expect(out.corrections[0]).toEqual({
      finding_id: 'f-2',
      supersedes_finding_id: 'f-1',
      captured_at: '2026-04-23T10:42:00Z',
      finding: 'no longer true',
      evidence: 'saw the opposite',
    })
  })
})

// ---------------------------------------------------------------------------
// I3: cross-unit suppression forgery.
//
// Every lane in a parallel run appends to ONE findings.jsonl, and indexFindingIds spans
// the whole file, so before this gate a `stale` record captured by unit sc-B could name
// sc-A's finding_id and delete sc-A's durable claim — and be reported as a VALID
// correction, i.e. the audit trail actively vouched for the forgery. finding_id is
// LLM-self-assigned free text, so this is reachable by an executor confusion, not just
// by malice. A correction may only supersede a finding from its OWN unit.
// ---------------------------------------------------------------------------
describe('resolveStaleCorrections — cross-unit targets', () => {
  const owned = (unit, id, over = {}) => durable(id, { unit_id: unit, ...over })
  const ownedCorrection = (unit, id, supersedes, over = {}) =>
    correction(id, supersedes, { unit_id: unit, ...over })

  it('refuses a correction naming another unit\'s finding, and leaves that finding promotable', () => {
    const victim = owned('sc-A', 'sc-A:local:1:1', { captured_at: '2026-07-20T10:00:00Z' })
    const forgery = ownedCorrection('sc-B', 'sc-B:local:1:1', 'sc-A:local:1:1', {
      captured_at: '2026-07-20T11:00:00Z',
    })

    const out = resolveStaleCorrections([victim, forgery])

    // The victim survives: only the forged correction itself is taken out of play.
    expect(out.candidates).toEqual([victim])
    expect(out.suppressedFindingIds).toEqual(['sc-B:local:1:1'])
    // And it is reported as INVALID, not vouched for as a valid correction.
    expect(out.corrections).toEqual([])
    expect(out.invalidCorrections).toHaveLength(1)
    expect(out.invalidCorrections[0]).toMatchObject({
      finding_id: 'sc-B:local:1:1',
      reason: 'cross_unit',
    })
  })

  it('does not let a cross-unit forgery ride the duplicate_target path to suppress claimants', () => {
    // Two units happen to share an id; a third unit names it. The duplicate_target rule
    // suppresses EVERY claimant, so without the unit gate one forged record deletes two
    // unrelated durable claims.
    const a = owned('sc-A', 'shared:1:1', { captured_at: '2026-07-20T10:00:00Z' })
    const b = owned('sc-B', 'shared:1:1', { captured_at: '2026-07-20T10:30:00Z' })
    const forgery = ownedCorrection('sc-C', 'sc-C:local:1:1', 'shared:1:1', {
      captured_at: '2026-07-20T11:00:00Z',
    })

    const out = resolveStaleCorrections([a, b, forgery])

    expect(out.candidates).toEqual([a, b])
    expect(out.invalidCorrections[0]).toMatchObject({ reason: 'cross_unit' })
  })

  it('still honours a correction naming its OWN unit\'s earlier finding', () => {
    const earlier = owned('sc-A', 'sc-A:local:1:1', { captured_at: '2026-07-20T10:00:00Z' })
    const own = ownedCorrection('sc-A', 'sc-A:local:1:2', 'sc-A:local:1:1', {
      captured_at: '2026-07-20T11:00:00Z',
    })

    const out = resolveStaleCorrections([earlier, own])

    expect(out.candidates).toEqual([])
    expect(out.invalidCorrections).toEqual([])
    expect(out.corrections).toHaveLength(1)
    expect(out.corrections[0].finding_id).toBe('sc-A:local:1:2')
    expect(out.suppressedFindingIds).toEqual(expect.arrayContaining(['sc-A:local:1:1', 'sc-A:local:1:2']))
  })

  it('is still duplicate_target when the ambiguity is genuinely within one unit', () => {
    const a = owned('sc-A', 'dup:1:1', { captured_at: '2026-07-20T10:00:00Z' })
    const b = owned('sc-A', 'dup:1:1', { captured_at: '2026-07-20T10:30:00Z' })
    const own = ownedCorrection('sc-A', 'sc-A:local:1:9', 'dup:1:1', {
      captured_at: '2026-07-20T11:00:00Z',
    })

    const out = resolveStaleCorrections([a, b, own])

    expect(out.invalidCorrections[0]).toMatchObject({ reason: 'duplicate_target' })
    expect(out.candidates).toEqual([])
  })

  // Records predating unit tagging carry no unit_id at all. Both sides read as the same
  // (empty) unit, so the legacy single-unit behaviour is preserved rather than broken.
  it('treats untagged legacy records as one unit', () => {
    const earlier = durable('f-1', { captured_at: '2026-07-20T10:00:00Z' })
    const own = correction('f-2', 'f-1', { captured_at: '2026-07-20T11:00:00Z' })

    const out = resolveStaleCorrections([earlier, own])

    expect(out.corrections).toHaveLength(1)
    expect(out.corrections[0].reason).toBeUndefined()
  })
})
