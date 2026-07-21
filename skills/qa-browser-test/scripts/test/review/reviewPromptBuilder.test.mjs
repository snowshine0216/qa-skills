import { describe, it, expect } from 'vitest'
import { buildReviewPrompt } from '../../lib/review/reviewPromptBuilder.mjs'

describe('buildReviewPrompt — strategy-test preamble', () => {
  it('embeds the preamble at the top of the prompt', () => {
    const out = buildReviewPrompt({
      testPlanText: '# Test progress\n## Scenarios\n### scenario-01 — X (P1)',
      objectsToCreate: { standalone_files: [], strategy_objects: [] },
      strategyTestRunDir: '/runs/abc',
    })
    expect(out).toContain('Skill({skill:"strategy-test"})')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildReviewPrompt({ testPlanText: 'x' })).toThrow(/strategyTestRunDir/)
  })
})

// Task 5 (ADR 0024 decision 10): the deterministic gate already proves structural
// completeness before the reviewer is dispatched, but the reviewer still needs the
// manifest and the original source declarations as ground truth to judge whether each
// check's action is mode-appropriate and whether the projection is a faithful write-up
// of the manifest's master/secondary distinction.
describe('buildReviewPrompt — coverage-contract v2 ground truth', () => {
  const manifest = {
    content_hash: 'deadbeef',
    execution_units: [
      { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'chk-1', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    ],
  }

  it('injects the manifest as ground truth when provided', () => {
    const out = buildReviewPrompt({
      testPlanText: '<!-- coverage_contract_version: 2 -->',
      strategyTestRunDir: '/runs/abc',
      manifest,
    })
    expect(out).toContain('deadbeef')
    expect(out).toContain('scenario-01--Library-Report--authoring')
    expect(out).toContain('chk-1')
  })

  it('injects source plan declarations as ground truth when provided', () => {
    const out = buildReviewPrompt({
      testPlanText: '<!-- coverage_contract_version: 2 -->',
      strategyTestRunDir: '/runs/abc',
      sourcePlanText: 'Iterates: metric-data-type = Date; String; Char',
    })
    expect(out).toContain('Iterates: metric-data-type = Date; String; Char')
  })

  it('omits any ground-truth section when neither manifest nor sourcePlanText is provided (v1 runs unaffected)', () => {
    const out = buildReviewPrompt({
      testPlanText: '# Test progress',
      strategyTestRunDir: '/runs/abc',
    })
    expect(out).not.toContain('Ground Truth')
    expect(out).not.toContain('Coverage Execution Manifest')
  })
})
