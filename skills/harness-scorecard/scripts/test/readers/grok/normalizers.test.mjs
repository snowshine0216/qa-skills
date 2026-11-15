import { describe, expect, it } from 'vitest'
import { normalizeVerdict, fallbackReason } from '../../../lib/readers/grok/verdicts.mjs'
import { extractTcIds } from '../../../lib/readers/grok/tcIds.mjs'
import { extractJiraKeys } from '../../../lib/readers/grok/jiraKeys.mjs'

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

describe('extractTcIds', () => {
  it.each([
    ['TC70781_08', ['TC70781_08']],
    ['TC96197_04, TC96197_08', ['TC96197_04', 'TC96197_08']],
    ['TC99187_04 / _05 / _08 / _09', ['TC99187_04', 'TC99187_05', 'TC99187_08', 'TC99187_09']],
    ['BCIN-7306_02/_04', ['BCIN-7306_02', 'BCIN-7306_04']],
    ['BCIN-9445_01', ['BCIN-9445_01']],
    ['TC85322', ['TC85322']],
    ['**TC95516_02** Tooltips Tab → Export to Excel', ['TC95516_02']],
    ['TC-01', []],
    ['A', []],
    // Consolidated review HTML forms (2026-11-14 survey of ~/Work/qa-runs/review-html)
    ['BCIN-6530_04/05/06', ['BCIN-6530_04', 'BCIN-6530_05', 'BCIN-6530_06']],
    ['TC90087_02-05, TC90188_01', ['TC90087_02', 'TC90087_03', 'TC90087_04', 'TC90087_05', 'TC90188_01']],
    ['TC90863_*, TC90865_05', ['TC90863_*', 'TC90865_05']],
    ['BCIN-9416_12hides all derived-element entry points', ['BCIN-9416_12']],
    ['TC89557_11,TC89557_20', ['TC89557_11', 'TC89557_20']],
    ['BCIN-6530_03 MDX ctx menu (BCIN-10483)', ['BCIN-6530_03']],
    ['TC97485_18 identical 3/3', ['TC97485_18']],
  ])('%j → %j', (text, expected) => {
    expect(extractTcIds(text)).toEqual(expected)
  })
})

describe('extractJiraKeys', () => {
  it('finds issue keys, ignores TC-case suffixes and non-issue tokens', () => {
    const text = 'Filed BCIN-10526 and BCDA-12032; see BCIN-6468_01 case. UTC-8, ISO-8601, SHA-256, UTF-8, TC-01. Dup of BCIN-10526.'
    expect(extractJiraKeys(text)).toEqual(['BCDA-12032', 'BCIN-10526'])
  })
})
