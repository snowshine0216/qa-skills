import { describe, expect, it } from 'vitest'
import { resolveUnitAccessSlots, hasUnresolvedLibrarySlots } from '../../lib/test-plan/planAccessSlots.mjs'
import { buildPlanAccessContext } from '../../lib/test-plan/planAccessRuntime.mjs'

const unit = { source_scenario_id: 'scenario-07', surface: 'Library-Report' }
const config = { QA_LIBRARY_DEFAULT_URL: 'https://primary.invalid/Library', ...Object.fromEntries([1, 2, 3, 4, 5]
  .flatMap((n) => [[`QA_LANE_${n}_USER`, `ai-admin-${n}`], [`QA_LANE_${n}_PASS`, `synthetic-secret-${n}`]])) }
const planAccess = buildPlanAccessContext({ config, envInfo: { envs: { library: {
  urls: { alternative: 'https://alternative.invalid/Library' }, users: { no_read: { user: 'restricted-reader' } },
} } } })
const wrap = (prose) => `<!-- unit: unit-id -->\n### unit-id — title\n**Setup:**\n${prose}\n**Checks:**\n- [ ] oracle {library.default.url}\n**Expected:** {library.default.user}\n**Notes:** Keep the filter\n`

describe('mutable plan Library access slot rendering', () => {
  it('resolves defaults with the deterministic assigned lane and leaves immutable sections intact', () => {
    const before = wrap('Open {library.default.url}; user {library.default.user}; password {library.default.password}; repeat {library.default.pass}')
    const after = resolveUnitAccessSlots(before, unit, planAccess)
    expect(after).toContain('Open https://primary.invalid/Library; user ai-admin-2; password synthetic-secret-2; repeat synthetic-secret-2')
    expect(after.slice(after.indexOf('**Checks:**'))).toBe(before.slice(before.indexOf('**Checks:**')))
    expect(hasUnresolvedLibrarySlots(after)).toBe(false)
  })

  it('resolves explicit named endpoints and restricted users from their declared slots', () => {
    const after = resolveUnitAccessSlots(wrap('Open {library.alternative.url}; sign in as {library.no_read.user}'), unit, planAccess)
    expect(after).toContain('Open https://alternative.invalid/Library; sign in as restricted-reader')
    expect(after).not.toContain('ai-admin-2')
  })

  it.each(['{library.missing.url}', '{library.missing.user}', '{library.no_read.password}', '${QA_LIBRARY_NO_READ_PASS}'])('blocks unresolved named slot %s without substituting lane credentials', (reference) => {
    expect(() => resolveUnitAccessSlots(wrap(reference), unit, planAccess)).toThrow('PLAN_ACCESS_SLOT_UNRESOLVED')
  })

  it('expands only wrapped supported runtime references once, preserving arbitrary words', () => {
    const after = resolveUnitAccessSlots(wrap('${QA_LIBRARY_DEFAULT_URL} ${QA_LIBRARY_DEFAULT_USER} ${QA_LIBRARY_DEFAULT_PASS} ${QA_LANE_2_PASS}; QA_LIBRARY_DEFAULT_PASS'), unit, planAccess)
    expect(after).toContain('https://primary.invalid/Library ai-admin-2 synthetic-secret-2 synthetic-secret-2; QA_LIBRARY_DEFAULT_PASS')
  })

  it('preserves historical bytes without context and does not inspect non-Library units', () => {
    const before = wrap('{library.default.url}')
    expect(resolveUnitAccessSlots(before, unit, null)).toBe(before)
    expect(resolveUnitAccessSlots(before, { ...unit, surface: 'Web' }, planAccess)).toBe(before)
  })

  it('respects section grammar across fences, headings, identities and legacy steps', () => {
    const before = '### scenario-07 — {library.default.url}\n**Steps:**\n1. [ ] Open {library.default.url}\n```md\n**Expected:**\n{library.default.user}\n```\n**Expected:** literal {library.default.url}\n**Notes:** {library.default.user}\n## Log\n{library.default.user}\n'
    const after = resolveUnitAccessSlots(before, unit, planAccess, { legacy: true })
    expect(after).toContain('### scenario-07 — {library.default.url}')
    expect(after).toContain('```md\n**Expected:**\nai-admin-2\n```')
    expect(after).toContain('**Expected:** literal {library.default.url}')
    expect(after).toContain('**Notes:** ai-admin-2\n## Log\n{library.default.user}')
  })
})
