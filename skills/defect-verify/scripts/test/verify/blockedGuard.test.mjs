// P4.1: an auto-mode blocked verdict needs results.json blocked { reason, workarounds }.
import { describe, it, expect } from 'vitest'
import { BLOCKED_CATEGORIES, blockedRefusal, missingBlockedField, workaroundsHint } from '../../lib/verify/blockedGuard.mjs'

const RUN_DIR = '/main/output/defect-verify/BCIN-1/20261128T0900Z-claude'
const GOOD = { category: 'env-down', reason: 'env down', workarounds: ['tried fallback env: also down'] }

describe('missingBlockedField', () => {
  it('is null when reason and at least one workaround are given', () => {
    expect(missingBlockedField({ verdict: 'blocked', blocked: GOOD })).toBeNull()
  })
  it('names blocked when the object is missing', () => {
    for (const r of [{}, { blocked: null }, { blocked: [] }, { blocked: 'x' }, null]) expect(missingBlockedField(r)).toBe('blocked')
  })
  it('names blocked.reason when it is empty or not a string', () => {
    for (const reason of [undefined, '', '   ', 3]) expect(missingBlockedField({ blocked: { ...GOOD, reason } })).toBe('blocked.reason')
  })
  it('names blocked.category when it is missing or not one of BLOCKED_CATEGORIES', () => {
    for (const category of [undefined, '', 'flaky', 3]) expect(missingBlockedField({ blocked: { ...GOOD, category } })).toBe('blocked.category')
  })
  it('the categories are the scorecard reason groups', () => {
    expect(BLOCKED_CATEGORIES).toEqual(['feature-flag', 'access', 'data', 'env-down', 'inclusion-unknown', 'other'])
  })
  it('names blocked.workarounds when it is not a list of >= 1 non-empty strings', () => {
    for (const workarounds of [undefined, [], 'x', [''], ['ok', ' '], [1]]) {
      expect(missingBlockedField({ blocked: { ...GOOD, workarounds } })).toBe('blocked.workarounds')
    }
  })
})

const reader = (results) => ({
  readJson: (p) => {
    if (!p.endsWith('/results.json')) throw new Error(`unexpected ${p}`)
    if (results instanceof Error) throw results
    return results
  },
})

describe('blockedRefusal', () => {
  it('step open: a non-blocked verdict or an unreadable results.json passes', async () => {
    expect(blockedRefusal(RUN_DIR, reader({ verdict: 'pass' }))).toBeNull()
    expect(blockedRefusal(RUN_DIR, reader(new Error('ENOENT')))).toBeNull()
  })
  it('step open: a blocked verdict without evidence refuses with exit 2 naming the field', () => {
    const res = blockedRefusal(RUN_DIR, reader({ verdict: 'blocked', blocked: { category: 'data', reason: 'x' } }))
    expect(res.code).toBe(2)
    expect(res.stderr).toMatch(/^defect-verify: refused: .*blocked\.workarounds/)
    expect(res.stderr.trim().split('\n')).toHaveLength(1)
  })
  it('step open: blocked with evidence passes', () => {
    expect(blockedRefusal(RUN_DIR, reader({ verdict: 'blocked', blocked: GOOD }))).toBeNull()
  })
  it('claimed (apply --verdict blocked): checks the evidence whatever results.json verdict says', () => {
    expect(blockedRefusal(RUN_DIR, reader({ verdict: 'pass' }), { claimed: true }).stderr).toMatch(/results\.json blocked\b/)
    expect(blockedRefusal(RUN_DIR, reader({ blocked: GOOD }), { claimed: true })).toBeNull()
  })
  it('claimed: a missing or unreadable results.json refuses', () => {
    const res = blockedRefusal(RUN_DIR, reader(new Error('ENOENT')), { claimed: true })
    expect(res.code).toBe(2)
    expect(res.stderr).toMatch(/refused: .*results\.json.*ENOENT/)
  })
})

describe('workaroundsHint (V2.4)', () => {
  it('names the fallback env only when the fallback is on', () => {
    expect(workaroundsHint({})).not.toMatch(/fallback/)
    expect(workaroundsHint({})).toMatch(/another ready env/)
    expect(workaroundsHint({ DEFECT_VERIFY_FALLBACK: 'true' })).toMatch(/the fallback env TEC_L_1183620/)
    expect(workaroundsHint({ DEFECT_VERIFY_FALLBACK: 'true', DEFECT_VERIFY_FALLBACK_ENV: 'tec-l-7' })).toMatch(/fallback env TEC_L_7/)
  })
  it('the refusal carries the hint for the run env', () => {
    const off = blockedRefusal(RUN_DIR, { ...reader({ verdict: 'blocked' }), env: {} })
    expect(off.stderr).toMatch(/try: another ready env/)
    expect(off.stderr).not.toMatch(/fallback env/)
    const on = blockedRefusal(RUN_DIR, { ...reader({ verdict: 'blocked' }), env: { DEFECT_VERIFY_FALLBACK: 'true' } })
    expect(on.stderr).toMatch(/the fallback env TEC_L_1183620/)
    expect(on.stderr.trim().split('\n')).toHaveLength(1)
  })
})
