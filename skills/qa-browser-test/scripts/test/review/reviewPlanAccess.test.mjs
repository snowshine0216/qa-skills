import { describe, expect, it } from 'vitest'
import { buildHeaderReviewRequest, buildLocalReviewRequest, buildReviewPrompt } from '../../lib/review/reviewPromptBuilder.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const headerText = '# Test Progress — SYNTHETIC\n\n## Library Access and Mandatory Parallel Execution\n\n| Lane | Library URL | User | Password | Assigned scenarios |\n| --- | --- | --- | --- | --- |\n| 1 | https://lab.example/Library | ai-admin-1 | synthetic-review-canary | scenario-01 |\n'
const shard = { id: 'library-01', unitIds: ['unit-1'], text: '<!-- unit: unit-1 -->\n**Setup:**\n1. [ ] Use password `synthetic-review-canary`.\n' }
const args = { headerText, manifest: { execution_units: [], checks: [] }, envInfo: {}, objects: null,
  rubrics: [{ id: 'environment', name: 'Environment', weight: 100, description: 'Access is clear' }], strategyTestRunDir: '/tmp/synthetic-review' }

describe('local plan credential exception remains outside review prompts', () => {
  it('redacts header and shard passwords while hashing original reviewed bytes', () => {
    const header = buildHeaderReviewRequest(args)
    const local = buildLocalReviewRequest({ ...args, shard, parsedPlan: { scenarios: [] } })
    expect(header.prompt).not.toContain('synthetic-review-canary')
    expect(local.prompt).not.toContain('synthetic-review-canary')
    expect(header.prompt).toContain('${QA_LANE_1_PASS}')
    expect(header.inputHashes.target_sha256).toBe(sha256Bytes(headerText))
    expect(local.inputHashes.target_sha256).toBe(sha256Bytes(shard.text))
  })

  it('redacts the legacy full-document reviewer path too', () => {
    const prompt = buildReviewPrompt({ ...args, testPlanText: `${headerText}\n${shard.text}` })
    expect(prompt).not.toContain('synthetic-review-canary')
  })

  it('keeps identities and oracle bytes when a password overlaps the word scenario', () => {
    const overlappingHeader = headerText.replace('synthetic-review-canary', 'scenario')
    const unitId = 'scenario-01--Library-Report--authoring'
    const checkId = 'scenario-01::check-01'
    const text = `<!-- unit: ${unitId} -->\n### ${unitId} — scenario oracle\n**Setup:**\n1. [ ] Use password scenario.\n2. [ ] Open the scenario report.\n**Checks:**\n- [ ] \`${checkId}\` scenario value is visible\n**Expected:** scenario value is visible\n`
    const local = buildLocalReviewRequest({ ...args, headerText: overlappingHeader,
      shard: { id: 'library-01', unitIds: [unitId], text }, parsedPlan: { scenarios: [] } })
    expect(local.prompt).toContain(`### ${unitId} — scenario oracle`)
    expect(local.prompt).toContain(`- [ ] \`${checkId}\` scenario value is visible`)
    expect(local.prompt).toContain('2. [ ] Open the ${QA_LANE_1_PASS} report.')
    expect(local.prompt).toContain('**Expected:** scenario value is visible')
    expect(local.prompt).toContain('Use password ${QA_LANE_1_PASS}.')
    expect(local.prompt).not.toContain('Use password scenario.')
    expect(local.inputHashes.target_sha256).toBe(sha256Bytes(text))
    const header = buildHeaderReviewRequest({ ...args, headerText: overlappingHeader })
    expect(header.prompt).toContain('ai-admin-1 | ${QA_LANE_1_PASS} | scenario-01')
    expect(header.inputHashes.target_sha256).toBe(sha256Bytes(overlappingHeader))
  })
})

it('projects mutable source actions before JSON escaping and preserves immutable manifest oracles', () => {
  const unitId = 'scenario-01--Library-Report--authoring'
  const originalAction = 'Open scenario report; reopen scenario report.'
  const source = { scenarios: [{ id: 'scenario-01', title: 'scenario title', steps: [{ action: originalAction, expected: 'scenario oracle' }] }] }
  const manifest = { execution_units: [{ id: unitId, source_scenario_id: 'scenario-01' }],
    checks: [{ unit_id: unitId, check_id: 'scenario-01::check-01', action: 'scenario action', expected: 'scenario oracle' }] }
  const request = buildLocalReviewRequest({ ...args, manifest, headerText: headerText.replace('synthetic-review-canary', 'scenario'),
    shard: { ...shard, unitIds: [unitId], text: shard.text.replaceAll('synthetic-review-canary', 'scenario') }, parsedPlan: source })
  expect(request.prompt).toContain('Open ${QA_LANE_1_PASS} report; reopen ${QA_LANE_1_PASS} report.')
  expect(request.prompt).toContain('"action": "scenario action"')
  expect(request.prompt).toContain('"expected": "scenario oracle"')
  expect(source.scenarios[0].steps[0].action).toBe(originalAction)
})
