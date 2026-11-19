import { describe, it, expect } from 'vitest'
import { guard, invalidOutputGuard, SCRIPT_REASONS_FOR_MISSING } from '../../lib/rules/guard.mjs'

const ALL_ROLES = ['baseline', 'test', 'diff']
const result = (over = {}) => ({
  class: 'SCRIPT', alternative: null, confidence: 'high', productCorrect: null, scriptReason: null,
  couldBeProduct: false, suggestKnown: null, ...over,
})
const run = (over = {}, ctx = {}) => guard({ result: result(over), prior: null, signals: [], imageRoles: [], ...ctx })

describe('guard: no guardrail', () => {
  it('keeps a confident SCRIPT without element-not-found', () => {
    expect(run()).toEqual({ class: 'SCRIPT', guardrails: [], couldBeProduct: false, notes: [] })
  })
})

describe('G1 IMAGE needs all three images and productCorrect true', () => {
  it('fires on a missing image', () => {
    const out = run({ class: 'IMAGE', productCorrect: true }, { imageRoles: ['baseline', 'test'] })
    expect(out.class).toBe('POSSIBLE PROD')
    expect(out.guardrails).toEqual([{ id: 'G1', from: 'IMAGE', to: 'POSSIBLE PROD', reason: 'IMAGE needs baseline, test and diff; missing diff' }])
  })

  it('fires when productCorrect is not true', () => {
    const out = run({ class: 'IMAGE', productCorrect: false }, { imageRoles: ALL_ROLES })
    expect(out.guardrails).toEqual([{ id: 'G1', from: 'IMAGE', to: 'POSSIBLE PROD', reason: 'IMAGE needs productCorrect true (got false)' }])
  })

  it('does not fire with three images, productCorrect true and high confidence', () => {
    expect(run({ class: 'IMAGE', productCorrect: true }, { imageRoles: ALL_ROLES })).toMatchObject({ class: 'IMAGE', guardrails: [] })
  })

  // Owner 2026-11-19 (relaxed policy, after the first live judged run): an added or extra UI element with
  // everything else working is IMAGE with the doubt noted; POSSIBLE PROD only when something is missing,
  // wrong or broken. So IMAGE stands at medium confidence; low confidence still ends POSSIBLE PROD (G2).
  it('does not fire on a medium-confidence IMAGE with three images and productCorrect true', () => {
    expect(run({ class: 'IMAGE', productCorrect: true, confidence: 'medium' }, { imageRoles: ALL_ROLES })).toMatchObject({ class: 'IMAGE', guardrails: [] })
  })
})

describe('G2 low confidence or POSSIBLE PROD as the alternative', () => {
  it('fires on low confidence', () => {
    const out = run({ class: 'ENV', confidence: 'low' })
    expect(out).toMatchObject({ class: 'POSSIBLE PROD', guardrails: [{ id: 'G2', from: 'ENV', to: 'POSSIBLE PROD', reason: 'judge confidence low' }] })
  })

  it('fires on alternative POSSIBLE PROD', () => {
    const out = run({ class: 'NOT ASSESSED', alternative: 'POSSIBLE PROD' })
    expect(out.guardrails).toEqual([{ id: 'G2', from: 'NOT ASSESSED', to: 'POSSIBLE PROD', reason: 'judge named POSSIBLE PROD as its alternative' }])
  })

  it('does not force an IMAGE call whose alternative is POSSIBLE PROD (added UI, doubt noted; owner 2026-11-19)', () => {
    const out = run({ class: 'IMAGE', productCorrect: true, confidence: 'medium', alternative: 'POSSIBLE PROD' }, { imageRoles: ALL_ROLES })
    expect(out).toMatchObject({ class: 'IMAGE', guardrails: [] })
  })

  it('still forces a SCRIPT call whose alternative is POSSIBLE PROD', () => {
    expect(run({ class: 'SCRIPT', scriptReason: 'flaky-retries', confidence: 'medium', alternative: 'POSSIBLE PROD' }).class).toBe('POSSIBLE PROD')
  })

  it('still forces a low-confidence IMAGE call', () => {
    const out = run({ class: 'IMAGE', productCorrect: true, confidence: 'low' }, { imageRoles: ALL_ROLES })
    expect(out.guardrails).toEqual([{ id: 'G2', from: 'IMAGE', to: 'POSSIBLE PROD', reason: 'judge confidence low' }])
  })

  it('does not fire on medium confidence with another alternative, nor on a POSSIBLE PROD call', () => {
    expect(run({ class: 'ENV', confidence: 'medium', alternative: 'SCRIPT' }).guardrails).toEqual([])
    expect(run({ class: 'POSSIBLE PROD', confidence: 'low' })).toMatchObject({ class: 'POSSIBLE PROD', guardrails: [] })
  })
})

describe('G3 SCRIPT on element-not-found needs a reason', () => {
  it('fires without a reason', () => {
    const out = run({ class: 'SCRIPT' }, { signals: ['element-not-found'] })
    expect(out.guardrails).toEqual([{ id: 'G3', from: 'SCRIPT', to: 'POSSIBLE PROD', reason: 'SCRIPT on element-not-found without a reason (selector-changed, flaky-retries, element-visible or hand-pass)' }])
  })

  it.each(SCRIPT_REASONS_FOR_MISSING)('does not fire with reason %s', (scriptReason) => {
    expect(run({ class: 'SCRIPT', scriptReason }, { signals: ['element-not-found'] }).guardrails).toEqual([])
  })

  it('does not fire without the element-not-found signal', () => {
    expect(run({ class: 'SCRIPT' }, { signals: ['invalid-selector'] }).guardrails).toEqual([])
  })
})

describe('G4 judge output invalid after the repair round', () => {
  it('is NOT ASSESSED with the first error', () => {
    expect(invalidOutputGuard({ judgeClass: 'SCRIPT', prior: 'POSSIBLE PROD', error: 'results: must be an array' })).toEqual({
      class: 'NOT ASSESSED', couldBeProduct: true,
      guardrails: [{ id: 'G4', from: 'SCRIPT', to: 'NOT ASSESSED', reason: 'judge output invalid: results: must be an array' }],
    })
  })

  it('keeps the doubt when the judge itself said POSSIBLE PROD', () => {
    expect(invalidOutputGuard({ judgeClass: 'POSSIBLE PROD', prior: 'SCRIPT', error: 'e' }).couldBeProduct).toBe(true)
    expect(invalidOutputGuard({ judgeClass: 'SCRIPT', prior: 'ENV', error: 'e' }).couldBeProduct).toBe(false)
  })

  it('takes from the prior, else NOT ASSESSED, when the judge gave no usable class', () => {
    expect(invalidOutputGuard({ judgeClass: 'BUG', prior: 'SCRIPT', error: 'e' }).guardrails[0].from).toBe('SCRIPT')
    expect(invalidOutputGuard({ judgeClass: undefined, prior: null, error: 'e' })).toMatchObject({ couldBeProduct: false, guardrails: [{ from: 'NOT ASSESSED' }] })
  })
})

describe('G5 judge said KNOWN', () => {
  it('turns into the alternative and notes the suggested ref', () => {
    const out = run({ class: 'KNOWN', alternative: 'SCRIPT', scriptReason: 'flaky-retries', suggestKnown: { ref: 'K-0007', reason: 'same as before' } })
    expect(out.class).toBe('SCRIPT')
    expect(out.guardrails).toEqual([{ id: 'G5', from: 'KNOWN', to: 'SCRIPT', reason: 'only rules may decide KNOWN' }])
    expect(out.notes).toEqual(['possibly KNOWN (K-0007): add to registry?'])
  })

  it('turns into POSSIBLE PROD without an alternative', () => {
    expect(run({ class: 'KNOWN' })).toMatchObject({ class: 'POSSIBLE PROD', guardrails: [{ id: 'G5', from: 'KNOWN', to: 'POSSIBLE PROD' }], notes: [] })
  })

  it('then the other guardrails still apply (KNOWN → IMAGE → POSSIBLE PROD on missing images)', () => {
    const out = run({ class: 'KNOWN', alternative: 'IMAGE', productCorrect: true }, { imageRoles: [] })
    expect(out.guardrails.map((g) => g.id)).toEqual(['G5', 'G1'])
    expect(out.class).toBe('POSSIBLE PROD')
  })

  it('a suggestion on a non-KNOWN call is noted too', () => {
    expect(run({ suggestKnown: { ref: 'BCIN-10526', reason: 'r' } }).notes).toEqual(['possibly KNOWN (BCIN-10526): add to registry?'])
  })
})

describe('couldBeProduct', () => {
  it('is true for POSSIBLE PROD, for the judge flag, and for SCRIPT/ENV on a POSSIBLE PROD prior', () => {
    expect(run({ class: 'POSSIBLE PROD' }).couldBeProduct).toBe(true)
    expect(run({ couldBeProduct: true }).couldBeProduct).toBe(true)
    expect(run({}, { prior: 'POSSIBLE PROD' }).couldBeProduct).toBe(true)
    expect(run({ class: 'ENV' }, { prior: 'POSSIBLE PROD' }).couldBeProduct).toBe(true)
    expect(run({}, { prior: 'SCRIPT' }).couldBeProduct).toBe(false)
  })
})

describe('property: guardrails never move a call away from POSSIBLE PROD', () => {
  const CLASSES = ['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'NOT ASSESSED', 'KNOWN']
  const ALTS = [null, 'POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'NOT ASSESSED']
  const combos = CLASSES.flatMap((cls) => ALTS.flatMap((alternative) => ['high', 'medium', 'low'].flatMap((confidence) =>
    [null, 'selector-changed'].flatMap((scriptReason) => [true, false, null].flatMap((productCorrect) =>
      [[], ['element-not-found']].flatMap((signals) => [[], ALL_ROLES].map((imageRoles) =>
        ({ over: { class: cls, alternative, confidence, scriptReason, productCorrect }, ctx: { signals, imageRoles } }))))))))

  it(`holds over ${combos.length} combinations`, () => {
    const outs = combos.map(({ over, ctx }) => ({ over, out: run(over, ctx) }))
    expect(outs.filter(({ over, out }) => over.class === 'POSSIBLE PROD' && out.class !== 'POSSIBLE PROD')).toEqual([])
    expect(outs.filter(({ out }) => out.class === 'KNOWN')).toEqual([])
    const moves = outs.flatMap(({ out }) => out.guardrails)
    expect(moves.filter((g) => g.id !== 'G5' && !['POSSIBLE PROD', 'NOT ASSESSED'].includes(g.to))).toEqual([])
    expect(moves.filter((g) => g.from === 'POSSIBLE PROD')).toEqual([])
    expect(outs.every(({ out }) => out.guardrails.every((g) => g.from !== g.to))).toBe(true)
  })
})
