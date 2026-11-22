import { describe, expect, it } from 'vitest'
import { normalizeVerdict, fallbackReason } from '../../../lib/readers/areview/verdicts.mjs'

describe('normalizeVerdict(result, classCell, notes) — real strings from ~/Work/qa-runs (2026-11-14 survey)', () => {
  it.each([
    ['PASS', '', 'hand-pass'],
    ['**PASS**', '**SCRIPT** (CI “not clickable” = License Expired overlay)', 'hand-pass'],
    ['PASS (product)', '', 'hand-pass'],
    ['PASS (product) · CI fail = SCRIPT', '', 'hand-pass'],
    ['PASS (product; continuity)', '', 'hand-pass'],
    ['**PASS**', '**PASS SCRIPT**', 'hand-pass'],
    ['PASS', 'script/env', 'hand-pass'],
    ['**FAIL**', '**FAIL PRODUCT**', 'product'],
    ['**FAIL**', '**product** (authoring enter/exit missing DELETE→204)', 'product'],
    ['FAIL PRODUCT (link-drill blocked)', '', 'product'],
    ['**PRODUCT**', '', 'product'],
    ['**FAIL**', '**SCRIPT**', 'hand-pass'],
    ['BLOCKED (credentials)', '', 'fallback'],
    ['**BLOCKED**', '', 'fallback'],
    ['INCONCLUSIVE (partial SCRIPT on Edit click only)', '', 'fallback'],
    ['ENV HOLD', '', 'fallback'],
    ['PRODUCT/ENV HOLD', '', 'fallback'],
    ['SKIPPED_KNOWN (r10 attribute editor, owner 2026-10-21)', '', 'known'],
    ['SKIP', 'known **FAIL PRODUCT**', 'known'],
  ])('%j + %j → %s', (result, cls, expected) => {
    expect(normalizeVerdict(result, cls)).toEqual({ ok: true, verdict: expected })
  })

  it('a bare FAIL with no class is ambiguous and quarantined, never guessed as product', () => {
    expect(normalizeVerdict('**FAIL**', '')).toEqual({ ok: false, reason: 'AMBIGUOUS_FAIL' })
  })

  it('non-verdict text is unknown', () => {
    expect(normalizeVerdict('incorrect username/password (2 runs)', '')).toEqual({ ok: false, reason: 'UNKNOWN_VERDICT' })
    expect(normalizeVerdict('', '')).toEqual({ ok: false, reason: 'UNKNOWN_VERDICT' })
  })
})

describe('fallbackReason', () => {
  it.each([
    ['BLOCKED (credentials)', '', 'credentials'],
    ['BLOCKED', 'Cannot auth as `web_memory`. 2 login attempts', 'credentials'],
    ['BLOCKED (fixture)', '', 'fixture'],
    ['BLOCKED', 'Browser could not launch. sandbox EPERM', 'sandbox'],
    ['ENV HOLD', '', 'env'],
    ['INCONCLUSIVE (partial SCRIPT on Edit click only)', '', 'inconclusive'],
    ['BLOCKED', 'owner STOP 16:37', 'owner-stop'],
    ['BLOCKED', 'something else', 'other'],
  ])('%j / %j → %s', (result, notes, expected) => {
    expect(fallbackReason(result, notes)).toBe(expected)
  })
})
