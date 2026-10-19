import { describe, it, expect } from 'vitest'
import { renderLegacyPlanAccess } from '../../lib/test-plan/legacyPlanAccess.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'

const access = { library: { url: 'https://synthetic.example/Library', lanes: [1, 2, 3, 4, 5]
  .map((laneId) => ({ laneId, user: `ai-admin-${laneId}`, password: 'synthetic-$&-$1' })) } }
const plan = { scenarios: [{ id: 'scenario-04', matrix: [{ surface: 'Library-Report', mode: 'authoring' }] },
  { id: 'scenario-02', matrix: [{ surface: 'BIWeb-Report', mode: 'authoring' }] }] }
const block = (id) => `<!-- sid: ${id} -->\n### ${id} — Authored report (P1)\n**Status:** ⏳ Pending\n**Steps:**\n1. [ ] Preserve authored text.\n**Expected:** Authored oracle\n`
const text = `# Test Progress\n## Scenarios\n${block('scenario-04')}\n${block('scenario-02')}\n## Manual Execution\n(none)\n`

describe('legacy display access projection', () => {
  it('preserves special password bytes, authored blocks, IDs and oracle', () => {
    const rendered = renderLegacyPlanAccess(text, plan, access)
    expect(rendered).toContain('using password synthetic-$&-$1.')
    expect(rendered).toContain('| ai-admin-1 | synthetic-$&-$1 |')
    expect(rendered).toContain(block('scenario-02'))
    expect(parseTestProgress(rendered).scenarios.map((scenario) => scenario.id)).toEqual(['scenario-04', 'scenario-02'])
    expect(parseTestProgress(rendered).scenarios.map((scenario) => scenario.expected)).toEqual(['Authored oracle', 'Authored oracle'])
  })

  it('is byte-idempotent across repeated preparation resumes', () => {
    const rendered = renderLegacyPlanAccess(text, plan, access)
    expect(renderLegacyPlanAccess(rendered, plan, access)).toBe(rendered)
  })
})
