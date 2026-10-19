import { expect, it } from 'vitest'
import { accessRows, maskCredentialProse } from '../../lib/test-plan/credentialContext.mjs'
import { renderPlanAccess } from '../../lib/test-plan/planAccess.mjs'
import { redactPlanAccess } from '../../lib/test-plan/planAccessRedaction.mjs'

const ref = (lane) => '${QA_LANE_' + lane + '_PASS}'
const expand = (text, rows) => text.replace(/\$\{QA_LANE_([1-5])_PASS\}/g,
  (_, lane) => rows.find((row) => row.laneId === Number(lane)).password)

it('projects literal substrings with longest matches, preserving exact reconstruction and idempotence', () => {
  const rows = ['needle', 'needle-long', '$&.[\\]{}()+?^', 'QA_LANE_', '🧪✅']
    .map((password, index) => Object.freeze({ laneId: index + 1, password }))
  const original = 'needle-long/needle; $&.[\\]{}()+?^; QA_LANE_; 🧪✅🧪✅; prefixedneedlesuffixed'
  const projected = maskCredentialProse(original, Object.freeze(rows))
  expect(projected).toBe(`${ref(2)}/${ref(1)}; ${ref(3)}; ${ref(4)}; ${ref(5)}${ref(5)}; prefixed${ref(1)}suffixed`)
  expect(expand(projected, rows)).toBe(original)
  expect(maskCredentialProse(projected, rows)).toBe(projected)
  expect(maskCredentialProse(`${ref(1)} ${ref(5)}`, rows)).toBe(`${ref(1)} ${ref(5)}`)
})

it('uses each table lane reference even when passwords are equal, and keeps row values ephemeral', () => {
  const access = { library: { url: 'https://synthetic.invalid/Library', lanes: [1, 2, 3, 4, 5]
    .map((laneId) => ({ laneId, user: `ai-admin-${laneId}`, password: 'synthetic-shared-canary' })) } }
  const raw = renderPlanAccess(access, {})
  const rows = accessRows(raw)
  const projected = redactPlanAccess(raw)
  for (const lane of access.library.lanes) {
    expect(projected).toContain(`| ${lane.laneId} | https://synthetic.invalid/Library | ${lane.user} | ${ref(lane.laneId)} |`)
  }
  expect(maskCredentialProse('synthetic-shared-canary', rows)).toBe(ref(1))
  expect(projected).not.toContain('synthetic-shared-canary')
  expect(redactPlanAccess(projected, raw)).toBe(projected)
  expect(raw).toBe(renderPlanAccess(access, {}))
})

it('preserves structural section labels and step ordinals when values overlap them', () => {
  const access = { library: { url: 'https://synthetic.invalid/Library', lanes: [
    { laneId: 1, user: 'ai-admin-1', password: 'Setup' },
    { laneId: 2, user: 'ai-admin-2', password: 'Notes' },
    { laneId: 3, user: 'ai-admin-3', password: '1' },
  ] } }
  const header = renderPlanAccess(access, {})
  const original = '**Setup:** Setup\n1. [ ] Setup 1\n**Expected:** Setup Notes 1\n**Notes:** Notes\n<!-- unit: scenario-01 -->'
  const projected = redactPlanAccess(original, header)
  expect(projected).toBe(`**Setup:** ${ref(1)}\n1. [ ] ${ref(1)} ${ref(3)}\n**Expected:** Setup Notes 1\n**Notes:** ${ref(2)}\n<!-- unit: scenario-01 -->`)
  expect(redactPlanAccess(projected, header)).toBe(projected)
  expect(expand(projected, accessRows(header))).toBe(original)
})

it.each(['`synthetic-tick-canary`', '  synthetic-space-canary  '])('recovers literal password bytes from the supported rendered table: %s', (password) => {
  const access = { library: { url: 'https://synthetic.invalid/Library', lanes: [{ laneId: 1, user: 'ai-admin-1', password }] } }
  const raw = renderPlanAccess(access, {})
  const rows = accessRows(raw)
  expect(rows[0].password).toBe(password)
  const action = `Use ${password}; preserve all exact bytes.`
  const projected = maskCredentialProse(action, rows)
  expect(projected).toBe(`Use ${ref(1)}; preserve all exact bytes.`)
  expect(expand(projected, rows)).toBe(action)
})
