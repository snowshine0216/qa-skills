import { describe, it, expect } from 'vitest'
import { buildReviewPrompt, buildLocalReviewRequest, buildHeaderReviewRequest } from '../../lib/review/reviewPromptBuilder.mjs'
import { localApplicableRubrics, headerApplicableRubrics } from '../../lib/review/reviewRubrics.mjs'

describe('buildReviewPrompt — strategy-test preamble', () => {
  it('embeds the preamble at the top of the prompt', () => {
    const out = buildReviewPrompt({
      testPlanText: '# Test progress\n## Scenarios\n### scenario-01 — X (P1)',
      objectsToCreate: { standalone_files: [], strategy_objects: [] },
      strategyTestRunDir: '/runs/abc',
    })
    expect(out).toContain('Read `skills/strategy-test/SKILL.md`')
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

  // Fix (review findings, same defect class as Task 8): formatManifestGroundTruth
  // unconditionally rendered `${c.dimension} = ${c.value}` for every check, which for a
  // schema-2 ACCEPTANCE check (action/expected, no dimension/value at all) produced
  // literally `undefined = undefined` in the qa-test-reviewer ground-truth prompt.
  it('renders an acceptance check as action → expected, never "undefined = undefined"', () => {
    const manifestWithAcceptance = {
      content_hash: 'deadbeef',
      execution_units: [
        { id: 'scenario-05--Library-Report--authoring', source_scenario_id: 'scenario-05', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      ],
      checks: [
        { check_id: 'acc-1', unit_id: 'scenario-05--Library-Report--authoring', check_kind: 'acceptance', action: 'Save the report', expected: 'Report saves without error', fixture_name: 'QA-Authoring-Report' },
      ],
    }
    const out = buildReviewPrompt({
      testPlanText: '<!-- coverage_contract_version: 2 -->',
      strategyTestRunDir: '/runs/abc',
      manifest: manifestWithAcceptance,
    })
    expect(out).toContain('Save the report → Report saves without error')
    expect(out).not.toContain('undefined')
  })

  // The pre-existing null-dimension parity canary (an ITERATION check with
  // dimension/value both null) must keep rendering literally "null = null" —
  // never be mistaken for an acceptance check or reformatted.
  it('keeps rendering the null-dimension parity canary as literal "null = null" (iteration check_kind, unchanged)', () => {
    const manifestWithCanary = {
      content_hash: 'deadbeef',
      execution_units: [
        { id: 'scenario-06--Library-Report--consumption', source_scenario_id: 'scenario-06', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      ],
      checks: [
        { check_id: 'canary-1', unit_id: 'scenario-06--Library-Report--consumption', check_kind: 'iteration', dimension: null, value: null },
      ],
    }
    const out = buildReviewPrompt({
      testPlanText: '<!-- coverage_contract_version: 2 -->',
      strategyTestRunDir: '/runs/abc',
      manifest: manifestWithCanary,
    })
    expect(out).toContain('null = null')
  })
})

// ── Task 14: structured per-target (local shard / header) v2 review requests ────

const MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'Login flow', priority: 'P1' }],
  execution_units: [
    { id: 'scenario-01--Library-Dashboard--view', source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
  ],
  checks: [
    { check_id: 'chk-001a', unit_id: 'scenario-01--Library-Dashboard--view', dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
  ],
  dependencies: [],
}

const PARSED_PLAN = {
  scenarios: [{ id: 'scenario-01', title: 'Login flow', steps: [{ action: 'Sign in', expected: 'Dashboard loads' }] }],
}

const OBJECTS = {
  standalone_files: [],
  strategy_objects: [{ name: 'QA-Dash', object_type: 'dashboard' }],
}

const ENV_INFO = { project: 'BCIN-TEST', envs: { library: { urls: { default: 'https://env/lib' }, users: { admin: 'ai-admin-1' } } } }

const SHARD = {
  id: 'library-01',
  unitIds: ['scenario-01--Library-Dashboard--view'],
  text: '<!-- unit: scenario-01--Library-Dashboard--view -->\n### unit — Login flow\n**Status:** Pending\n',
}

const HEADER_TEXT = '# Test Progress — BCIN-TEST\n<!-- coverage_contract_version: 2 -->\n'

describe('buildLocalReviewRequest — coverage-contract v2 per-shard structured review', () => {
  it('embeds the shard content, a bounded manifest/source/objects slice, the rubric table, and expected input_hashes to echo back', () => {
    const { prompt, inputHashes } = buildLocalReviewRequest({
      shard: SHARD, headerText: HEADER_TEXT, manifest: MANIFEST, parsedPlan: PARSED_PLAN, objects: OBJECTS,
      rubrics: localApplicableRubrics(), strategyTestRunDir: '/runs/abc',
    })
    expect(prompt).toContain(SHARD.text)
    expect(prompt).toContain('scenario-01--Library-Dashboard--view')
    expect(prompt).toContain('QA-Dash')
    expect(prompt).toContain('Login flow')
    expect(prompt).toContain('step_specificity')
    expect(prompt).toContain(JSON.stringify({ kind: 'shard', shard_id: 'library-01' }))
    expect(prompt).toContain(inputHashes.target_sha256)
    expect(Buffer.byteLength(prompt, 'utf8')).toBeLessThanOrEqual(64 * 1024)
    for (const key of ['target_sha256', 'header_sha256', 'manifest_slice_sha256', 'source_slice_sha256', 'objects_slice_sha256', 'rubric_sha256']) {
      expect(inputHashes[key]).toMatch(/^[0-9a-f]{64}$/)
    }
  })

  it('is a pure function of its inputs — identical inputs produce identical inputHashes', () => {
    const args = { shard: SHARD, headerText: HEADER_TEXT, manifest: MANIFEST, parsedPlan: PARSED_PLAN, objects: OBJECTS, rubrics: localApplicableRubrics(), strategyTestRunDir: '/runs/abc' }
    const a = buildLocalReviewRequest(args)
    const b = buildLocalReviewRequest({ ...args })
    expect(a.inputHashes).toEqual(b.inputHashes)
  })

  it('changes target_sha256 when the shard text changes, leaving other hashes stable', () => {
    const base = { shard: SHARD, headerText: HEADER_TEXT, manifest: MANIFEST, parsedPlan: PARSED_PLAN, objects: OBJECTS, rubrics: localApplicableRubrics(), strategyTestRunDir: '/runs/abc' }
    const a = buildLocalReviewRequest(base)
    const b = buildLocalReviewRequest({ ...base, shard: { ...SHARD, text: SHARD.text + '\nedited' } })
    expect(b.inputHashes.target_sha256).not.toBe(a.inputHashes.target_sha256)
    expect(b.inputHashes.manifest_slice_sha256).toBe(a.inputHashes.manifest_slice_sha256)
  })

  it('never embeds an unrelated shard\'s units (bounded slice)', () => {
    const manifestWithExtra = {
      ...MANIFEST,
      execution_units: [...MANIFEST.execution_units, { id: 'other-unit', source_scenario_id: 'scenario-02', surface: 'Webstation-Editor', mode: 'view', kind: 'browser', coverage_depth: 'secondary' }],
    }
    const { prompt } = buildLocalReviewRequest({ shard: SHARD, headerText: HEADER_TEXT, manifest: manifestWithExtra, parsedPlan: PARSED_PLAN, objects: OBJECTS, rubrics: localApplicableRubrics(), strategyTestRunDir: '/runs/abc' })
    expect(prompt).not.toContain('other-unit')
  })
})

describe('buildHeaderReviewRequest — coverage-contract v2 global structured review', () => {
  it('embeds the header content, the global manifest/env/objects context, the header-only rubric table, and target_sha256 === header_sha256', () => {
    const { prompt, inputHashes } = buildHeaderReviewRequest({
      headerText: HEADER_TEXT, manifest: MANIFEST, envInfo: ENV_INFO, objects: OBJECTS,
      rubrics: headerApplicableRubrics(), strategyTestRunDir: '/runs/abc',
    })
    expect(prompt).toContain(HEADER_TEXT)
    expect(prompt).toContain('object_inventory')
    expect(prompt).not.toContain('step_specificity') // not a header-applicable rubric
    expect(prompt).toContain(JSON.stringify({ kind: 'header' }))
    expect(inputHashes.target_sha256).toBe(inputHashes.header_sha256)
    expect(Buffer.byteLength(prompt, 'utf8')).toBeLessThanOrEqual(64 * 1024)
  })

  it('is a pure function of its inputs', () => {
    const args = { headerText: HEADER_TEXT, manifest: MANIFEST, envInfo: ENV_INFO, objects: OBJECTS, rubrics: headerApplicableRubrics(), strategyTestRunDir: '/runs/abc' }
    const a = buildHeaderReviewRequest(args)
    const b = buildHeaderReviewRequest({ ...args })
    expect(a.inputHashes).toEqual(b.inputHashes)
  })

  it('stays under the 64 KiB ceiling for a large manifest by summarizing (not embedding) manifest units/checks', () => {
    // A realistic v2 manifest — 283 browser + 22 unsupported units, 617 checks —
    // whose full pretty-printed embedding blows well past the 64 KiB reviewer-prompt
    // ceiling. The header review only judges Prerequisites/Environment header text, so
    // it needs fixture NAMES + counts, never the per-unit/per-check arrays.
    const bigManifest = {
      coverage_contract_version: 2,
      manifest_schema_version: 2,
      expected_counts: { source_scenarios: 107, browser_units: 283, unsupported_units: 22, checks: 617, acceptance_checks: 470 },
      execution_units: [
        ...Array.from({ length: 22 }, (_, i) => ({ id: `u-uns-${i}`, kind: 'unsupported', source_scenario_id: `scenario-${i}`, surface: 'Mobile-Report', mode: 'consumption' })),
        ...Array.from({ length: 283 }, (_, i) => ({ id: `u-${i}`, kind: 'browser', source_scenario_id: `scenario-${i}`, surface: 'Library-Report', mode: 'consumption', coverage_depth: 'master' })),
      ],
      checks: Array.from({ length: 617 }, (_, i) => ({ check_id: `${'c'.repeat(60)}${String(i).padStart(4, '0')}`, unit_id: `u-${i % 283}`, dimension: 'delivery', value: `v-${i}`, fixture_name: `FIX_${i % 6}`, coverage_depth: 'master', check_kind: i < 147 ? 'iteration' : 'acceptance' })),
      fixture_groups: [], dependencies: [], warnings: [],
    }
    const { prompt } = buildHeaderReviewRequest({
      headerText: HEADER_TEXT, manifest: bigManifest, envInfo: ENV_INFO, objects: {},
      rubrics: headerApplicableRubrics(), strategyTestRunDir: '/runs/abc',
    })
    expect(Buffer.byteLength(prompt, 'utf8')).toBeLessThanOrEqual(64 * 1024)
    // object_inventory ground truth (fixture names) must survive
    expect(prompt).toContain('FIX_0')
    expect(prompt).toContain('FIX_5')
    // the raw per-check identity must NOT be embedded wholesale
    expect(prompt).not.toContain(bigManifest.checks[0].check_id)
    // counts stay available as context
    expect(prompt).toContain('617')
  })
})
