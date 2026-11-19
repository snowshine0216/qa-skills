// areview row facts (SPEC-scorecard-areview §1). Pure: no mocks, real values.
import { describe, expect, it } from 'vitest'
import { clearanceFacts, decisionFacts, handFacts, triageOf, visualComplete } from '../../../lib/readers/areview/facts.mjs'

describe('triageOf: the first call mapped to the existing triage enum', () => {
  it.each([
    ['POSSIBLE PROD', 'possible-prod'],
    ['SCRIPT', 'script'],
    ['IMAGE', 'image'],
    ['ENV', 'env'],
    ['KNOWN', 'known'],
    ['NOT ASSESSED', 'not-assessed'],
  ])('%s → %s', (cls, triage) => expect(triageOf(cls)).toBe(triage))

  it('an unknown token is null, never a guess', () => expect(triageOf('MAYBE')).toBeNull())
})

describe('handFacts: local hand verdicts, normalized like the Grok hand parser', () => {
  const hand = (verdict, cls = null, extra = {}) => ({ verdict, class: cls, when: '2026-11-21', jira: null, ...extra })

  it.each([
    [hand('PASS'), { hand: 'hand-pass', fallbackReason: null, known: false }],
    [hand('FAIL PRODUCT', 'PRODUCT'), { hand: 'product', fallbackReason: null, known: false }],
    [hand('FAIL SCRIPT', 'SCRIPT'), { hand: 'hand-pass', fallbackReason: null, known: false }],
    [hand('FAIL SCRIPT', 'ENV'), { hand: 'hand-pass', fallbackReason: null, known: false }],
    [hand('BLOCKED (owner stop)'), { hand: 'fallback', fallbackReason: 'owner-stop', known: false }],
    [hand('INCONCLUSIVE (no output)'), { hand: 'fallback', fallbackReason: 'inconclusive', known: false }],
  ])('%j', (record, expected) => expect(handFacts(record, false)).toMatchObject({ ...expected, handAt: '2026-11-21', inherited: false }))

  it('keeps the raw verdict and the Jira key the check filed', () => {
    expect(handFacts(hand('FAIL PRODUCT', 'PRODUCT', { jira: 'BCIN-9999' }), true)).toMatchObject({
      handVerdict: 'FAIL PRODUCT', jiraKeys: ['BCIN-9999'], inherited: true,
    })
  })

  it('a SKIPPED_KNOWN record marks the call known and leaves hand empty (as the Grok rows do)', () => {
    expect(handFacts(hand('SKIPPED_KNOWN (BCIN-10526)'), false)).toMatchObject({ hand: null, known: true })
  })

  it('no record: no hand facts', () => {
    expect(handFacts(null, false)).toEqual({ hand: null, fallbackReason: null, handAt: null, handVerdict: null, inherited: null, known: false, jiraKeys: [] })
  })
})

describe('decisionFacts', () => {
  const decision = (overrides = {}) => ({
    class: 'IMAGE', decidedBy: 'guardrail:G2', rulesFired: ['R-IMG'], guardrails: [{ id: 'G2', from: 'IMAGE', to: 'POSSIBLE PROD', reason: 'error dialog' }],
    versions: { pack: '1a2b3c4d', judge: '5e6f7a8b', synth: null, model: 'claude-opus' }, ...overrides,
  })

  it('names the decidedBy family, the rule, the guardrails fired and the versions', () => {
    expect(decisionFacts('rule:R-ENV-TRIGGER', decision({ guardrails: [] }))).toEqual({
      decidedBy: 'rule', rule: 'R-ENV-TRIGGER', rulesFired: ['R-IMG'], guardrails: [], versions: { pack: '1a2b3c4d', judge: '5e6f7a8b', synth: null, model: 'claude-opus' },
    })
    expect(decisionFacts('guardrail:G2', decision())).toMatchObject({ decidedBy: 'guardrail', rule: null, guardrails: [{ id: 'G2', from: 'IMAGE', to: 'POSSIBLE PROD' }] })
  })

  it('an owner carry-forward names its carry rule (rulesFired)', () => {
    expect(decisionFacts('owner', decision({ rulesFired: ['R-CARRY'] }))).toMatchObject({ decidedBy: 'owner', rule: 'R-CARRY' })
  })

  it('no decision in the case file: the family still comes from the summary, the rest is null', () => {
    expect(decisionFacts('llm:Job#1:abc', null)).toEqual({ decidedBy: 'llm', rule: null, rulesFired: null, guardrails: null, versions: null })
  })
})

describe('visualComplete', () => {
  const kase = (signals, kinds) => ({ signals: signals.map((id) => ({ id })), evidence: kinds.map((kind) => ({ kind, path: `evidence/${kind}.png` })) })

  it('null when the case is not visual (no screenshot-mismatch signal)', () => {
    expect(visualComplete(kase(['invalid-selector'], []))).toBeNull()
  })

  it('true when every Spectre set has baseline, test and diff', () => {
    expect(visualComplete(kase(['screenshot-mismatch'], ['spectre-run', 'spectre-baseline', 'spectre-test', 'spectre-diff']))).toBe(true)
  })

  it('false when a set misses an image or there is no set', () => {
    expect(visualComplete(kase(['screenshot-mismatch'], ['spectre-run', 'spectre-baseline', 'spectre-test']))).toBe(false)
    expect(visualComplete(kase(['screenshot-mismatch'], []))).toBe(false)
  })
})

describe('clearanceFacts (facts only; settlement is T20)', () => {
  const clearance = (call, attribution, observedAt) => ({
    kind: 'Outcome', event: 'clearance', settles: call, caseKey: 'k', observedAt,
    value: { call, attribution, failBuild: 3, passBuild: 4, failCommit: 'aaaaaaa', passCommit: 'bbbbbbb', specChanged: ['tests/a.spec.js'], productVersion: { from: '1', to: '1' } },
  })

  it('the latest clearance naming the call', () => {
    const events = [clearance('run:c1', 'neither', '2026-11-21T00:00:00Z'), clearance('run:c1', 'test-changed-only', '2026-11-22T00:00:00Z'), clearance('run:c2', 'both', '2026-11-23T00:00:00Z')]
    expect(clearanceFacts('run:c1', events)).toEqual({
      attribution: 'test-changed-only', observedAt: '2026-11-22T00:00:00Z', failBuild: 3, passBuild: 4,
      failCommit: 'aaaaaaa', passCommit: 'bbbbbbb', specChanged: ['tests/a.spec.js'], productVersion: { from: '1', to: '1' },
    })
  })

  it('null when no clearance names the call', () => expect(clearanceFacts('run:c9', [])).toBeNull())
})
