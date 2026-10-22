import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  isBlockCode, selectFailedBlocked, stepMarkers, selectEvidence,
  resolveUses, buildJoinRecord, buildSidecar, parseStepNumber,
} from '../../lib/run-reporting/reproReportBuilder.mjs'
import { buildReproManifest, runReproReport } from '../../lib/run-reporting/reproReportBuilder.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'
import { initializeInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'

describe('selectFailedBlocked', () => {
  it('keeps fail and blocked, drops pass/skipped/pending, preserves order', () => {
    const scen = [
      { id: 'scenario-01', status: 'pass' },
      { id: 'scenario-02', status: 'fail' },
      { id: 'scenario-03', status: 'blocked' },
      { id: 'scenario-04', status: 'skipped' },
      { id: 'scenario-05', status: 'pending' },
    ]
    expect(selectFailedBlocked(scen).map(s => s.id)).toEqual(['scenario-02', 'scenario-03'])
  })
})

describe('parseStepNumber', () => {
  it('returns 0 for step-0 (not null)', () => {
    expect(parseStepNumber('step-0')).toBe(0)
  })
  it('returns 1 for step-1', () => {
    expect(parseStepNumber('step-1')).toBe(1)
  })
  it('returns null for a non-step component', () => {
    expect(parseStepNumber('foo')).toBeNull()
  })
  it('returns null for null input', () => {
    expect(parseStepNumber(null)).toBeNull()
  })
  it('returns null for undefined input', () => {
    expect(parseStepNumber(undefined)).toBeNull()
  })
  it('returns null for "step-" with no digit', () => {
    expect(parseStepNumber('step-')).toBeNull()
  })
  it('returns null for "step-abc"', () => {
    expect(parseStepNumber('step-abc')).toBeNull()
  })
})

describe('stepMarkers', () => {
  it('maps errors[].component step-N to ❌ (non-block) and 🚫 (block); others neutral', () => {
    const steps = [
      { action: 'Sign in to Library' },
      { action: 'Open cubeReport in tree presentation' },
      { action: 'Data Explorer drill to elements' },
      { action: 'Click / multi-select element rows' },
      { action: 'Add one element to the Report Filter' },
    ]
    // scenario-11 real errors: step-3 OPERATION_ABSENT, step-5 UI_CONTROL_ABSENT
    const errors = [
      { component: 'step-3', code: 'OPERATION_ABSENT' },
      { component: 'step-5', code: 'UI_CONTROL_ABSENT' },
    ]
    const out = stepMarkers(steps, errors)
    expect(out.map(s => s.marker)).toEqual(['neutral', 'neutral', '❌', 'neutral', '❌'])
    expect(out[2]).toMatchObject({ n: 3, action: 'Data Explorer drill to elements', marker: '❌' })
  })

  it('marks a DEPENDENCY_BLOCKED step as 🚫', () => {
    const steps = [{ action: 'a' }, { action: 'b' }]
    const errors = [{ component: 'step-2', code: 'DEPENDENCY_BLOCKED' }]
    expect(stepMarkers(steps, errors).map(s => s.marker)).toEqual(['neutral', '🚫'])
  })

  it('ignores checkbox done flags entirely (only errors[] drive markers)', () => {
    const steps = [{ action: 'a', done: false }, { action: 'b', done: true }]
    const errors = [{ component: 'step-1', code: 'OPERATION_ABSENT' }]
    // step-2 has done:true but no error → neutral; step-1 has done:false + error → ❌
    expect(stepMarkers(steps, errors).map(s => s.marker)).toEqual(['❌', 'neutral'])
  })
})

describe('selectEvidence', () => {
  it('KEY = error screenshots; gallery = dir of first KEY shot', () => {
    const errors = [
      { screenshot: 'scenarios/scenario-11/attempts/1/screenshots/005-x.png' },
      { screenshot: 'scenarios/scenario-11/attempts/1/screenshots/010-y.png' },
    ]
    const out = selectEvidence(errors, ['scenarios/scenario-11/attempts/1/screenshots'])
    expect(out.key).toEqual([
      'scenarios/scenario-11/attempts/1/screenshots/005-x.png',
      'scenarios/scenario-11/attempts/1/screenshots/010-y.png',
    ])
    expect(out.galleryDir).toBe('scenarios/scenario-11/attempts/1/screenshots')
  })

  it('falls back to the latest attempts dir when no error screenshot', () => {
    const out = selectEvidence([], [
      'scenarios/scenario-09/attempts/1/screenshots',
      'scenarios/scenario-09/attempts/2/screenshots',
    ])
    expect(out.key).toEqual([])
    expect(out.galleryDir).toBe('scenarios/scenario-09/attempts/2/screenshots')
  })

  it('returns null gallery when there are no errors and no attempts', () => {
    expect(selectEvidence([], [])).toEqual({ key: [], galleryDir: null })
  })

  // P1: bare filename (no directory separator) — dirname returns "." which is wrong
  it('bare screenshot filename (no dir separator) + no attemptsDirs → galleryDir: null', () => {
    const out = selectEvidence([{ screenshot: 'bare.png' }], [])
    expect(out.key).toEqual(['bare.png'])
    expect(out.galleryDir).toBeNull()
  })

  it('bare screenshot filename + attemptsDirs present → falls back to latest attempts dir (not ".")', () => {
    const out = selectEvidence([{ screenshot: 'bare.png' }], ['scenarios/x/attempts/1/screenshots'])
    expect(out.key).toEqual(['bare.png'])
    expect(out.galleryDir).toBe('scenarios/x/attempts/1/screenshots')
  })
})

const OBJECTS_FIXTURE = {
  strategy_objects: [
    { name: 'RPT_IntelligentCube', object_type: 'report', target_location: '/Shared Reports/BCIN-8099/', object_id: '906D1E304A42A1F05BAE2A93BB4907DE' },
  ],
  standalone_files: [
    { name: 'test_prompt_3col.csv', path: 'test-data/test_prompt_3col.csv' },
  ],
}

describe('resolveUses', () => {
  it('resolves a strategy object by exact name', () => {
    const out = resolveUses(['RPT_IntelligentCube'], OBJECTS_FIXTURE)
    expect(out[0]).toMatchObject({
      name: 'RPT_IntelligentCube', resolved: true, object_type: 'report',
      object_id: '906D1E304A42A1F05BAE2A93BB4907DE',
    })
  })

  it('resolves a standalone file by exact name', () => {
    const out = resolveUses(['test_prompt_3col.csv'], OBJECTS_FIXTURE)
    expect(out[0]).toMatchObject({ name: 'test_prompt_3col.csv', resolved: true })
  })

  it('passes an unresolved token (alias) through with resolved:false', () => {
    const out = resolveUses(['cubeReport'], OBJECTS_FIXTURE)
    expect(out[0]).toEqual({ name: 'cubeReport', resolved: false })
  })
})

// Checklist 2 / Task 7 (release, fix A4) — resolveUses resolves through real component
// records when present, the legacy adapter otherwise (never mixing the two).
describe('resolveUses — component records vs legacy adapter (Task 7 release)', () => {
  it('a legacy entry with no components[] resolves through the adapter: synthetic component + advisory claims for its cached fields', () => {
    const out = resolveUses(['RPT_IntelligentCube'], OBJECTS_FIXTURE)
    expect(out[0].components).toEqual([
      { component_id: 'RPT_IntelligentCube', status: 'unverified', verification: null },
    ])
    expect(out[0].advisory).toContainEqual({
      field: 'object_id', value: '906D1E304A42A1F05BAE2A93BB4907DE', reason: 'no_live_evidence',
    })
  })

  it('an entry that already carries real components[] passes them through unchanged — no advisory field, no synthetic downgrade', () => {
    const objectsWithComponents = {
      strategy_objects: [{
        name: 'RPT_Verified', object_type: 'report', target_location: '/Shared Reports/BCIN-8099/',
        components: [{
          component_id: 'grid', status: 'ready',
          verification: {
            component_id: 'grid', verified_field: 'row_count', observed_value: 10000,
            verified_at: '2026-07-23T00:00:00Z', status: 'ready',
            evidence_ref: 'objects/RPT_Verified/screenshots/001-grid.png',
          },
        }],
      }],
      standalone_files: [],
    }
    const out = resolveUses(['RPT_Verified'], objectsWithComponents)
    expect(out[0].components).toEqual(objectsWithComponents.strategy_objects[0].components)
    expect(out[0].advisory).toBeUndefined()
  })

  it('a standalone file (presence-only, no components[]) also resolves through the adapter', () => {
    const out = resolveUses(['test_prompt_3col.csv'], OBJECTS_FIXTURE)
    expect(out[0].components).toEqual([
      { component_id: 'test_prompt_3col.csv', status: 'unverified', verification: null },
    ])
  })
})

const ENV_FIXTURE = {
  url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
  user: 'mstr1',
}

describe('buildJoinRecord', () => {
  const parsed = {
    id: 'scenario-11', title: 'Cube browse/drill/filter parity', priority: 'P1',
    uses: ['RPT_IntelligentCube'],
    steps: [{ action: 'Sign in' }, { action: 'Open cube' }, { action: 'Drill' }, { action: 'Multi-select' }, { action: 'Add filter' }],
    expected: 'all browse/drill/filter behaviors match the normal-report arm.',
  }
  const result = {
    scenario_id: 'scenario-11', status: 'fail', steps_total: 5, steps_pass: 2,
    knowledge_required: 'cube editor model on 26.07',
    observations: ['Step 3 FAIL: flat attrs'],
    errors: [
      { component: 'step-3', code: 'OPERATION_ABSENT', detail: 'flat attrs', message: 'no drill', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/005-x.png' },
      { component: 'step-5', code: 'UI_CONTROL_ABSENT', detail: 'no report filter', message: 'parity fails', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/010-y.png' },
    ],
  }

  it('builds the per-scenario record joining steps, markers, codes, expected, uses, evidence', () => {
    const rec = buildJoinRecord({
      scenarioId: 'scenario-11', status: 'fail', parsedScenario: parsed, result,
      objects: OBJECTS_FIXTURE, env: ENV_FIXTURE,
      attemptsDirs: ['scenarios/scenario-11/attempts/1/screenshots'],
    })
    expect(rec.scenario_id).toBe('scenario-11')
    expect(rec.priority).toBe('P1')
    expect(rec.status).toBe('fail')
    expect(rec.steps_pass).toBe(2)
    expect(rec.steps_total).toBe(5)
    expect(rec.codes.sort()).toEqual(['OPERATION_ABSENT', 'UI_CONTROL_ABSENT'])
    expect(rec.steps.map(s => s.marker)).toEqual(['neutral', 'neutral', '❌', 'neutral', '❌'])
    expect(rec.expected).toContain('match the normal-report arm')
    expect(rec.uses[0]).toMatchObject({ name: 'RPT_IntelligentCube', resolved: true })
    expect(Array.isArray(rec.derived_objects)).toBe(true)
    expect(rec.evidence.key).toHaveLength(2)
    expect(rec.where_broke).toHaveLength(2)
    expect(rec.where_broke[0]).toMatchObject({ step: 3, code: 'OPERATION_ABSENT' })
  })

  it('degrades gracefully when errors[] is empty', () => {
    const rec = buildJoinRecord({
      scenarioId: 'scenario-99', status: 'fail',
      parsedScenario: { id: 'scenario-99', title: 't', priority: 'P2', uses: [], steps: [{ action: 'x' }], expected: 'e' },
      result: { scenario_id: 'scenario-99', status: 'fail', steps_total: 1, steps_pass: 0, observations: ['obs only'], errors: [] },
      objects: OBJECTS_FIXTURE, env: ENV_FIXTURE, attemptsDirs: [],
    })
    expect(rec.codes).toEqual([])
    expect(rec.where_broke).toEqual([])
    expect(rec.no_structured_error).toBe(true)
    expect(rec.observations).toEqual(['obs only'])
    expect(rec.steps.every(s => s.marker === 'neutral')).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 8 — coverage-contract v2: link evidence per (dimension, value)
// ─────────────────────────────────────────────────────────────────────────────

describe('buildJoinRecord — coverage-contract v2 evidence (Task 8)', () => {
  const parsed = {
    id: 'scenario-04--Library-Report--consumption', title: 'Metric formatting parity', priority: 'P1',
    uses: ['QA-MetricType-Report'], steps: [{ action: 'Open for consumption' }],
    expected: 'metric formats match master coverage.',
  }
  const CHECK_RESULTS = [
    { check_id: 'c1', unit_id: 'scenario-04--Library-Report--consumption', dimension: 'metric-data-type', value: 'Date', status: 'pass', coverage_depth: 'secondary', evidence: 'observed Date parity ok' },
    { check_id: 'c2', unit_id: 'scenario-04--Library-Report--consumption', dimension: 'metric-data-type', value: 'String', status: 'fail', coverage_depth: 'secondary', evidence: 'observed String mismatch' },
  ]

  it('derives a checks[] field from result.check_results, one entry per (dimension, value) with its evidence pointer', () => {
    const rec = buildJoinRecord({
      scenarioId: 'scenario-04--Library-Report--consumption', status: 'fail', parsedScenario: parsed,
      result: { scenario_id: 'scenario-04--Library-Report--consumption', status: 'fail', steps_total: 1, steps_pass: 0, observations: [], errors: [], check_results: CHECK_RESULTS },
      objects: OBJECTS_FIXTURE, env: ENV_FIXTURE, attemptsDirs: [],
    })
    expect(rec.checks).toEqual([
      { dimension: 'metric-data-type', value: 'Date', status: 'pass', coverage_depth: 'secondary', evidence: 'observed Date parity ok' },
      { dimension: 'metric-data-type', value: 'String', status: 'fail', coverage_depth: 'secondary', evidence: 'observed String mismatch' },
    ])
  })

  it('defaults to an empty checks[] for a v1 result with no check_results field', () => {
    const rec = buildJoinRecord({
      scenarioId: 'scenario-99', status: 'fail',
      parsedScenario: { id: 'scenario-99', title: 't', priority: 'P2', uses: [], steps: [{ action: 'x' }], expected: 'e' },
      result: { scenario_id: 'scenario-99', status: 'fail', steps_total: 1, steps_pass: 0, observations: [], errors: [] },
      objects: OBJECTS_FIXTURE, env: ENV_FIXTURE, attemptsDirs: [],
    })
    expect(rec.checks).toEqual([])
  })

  // Fix (review findings, same defect class as Task 8): buildCoverageEvidence dropped
  // check_kind/action/expected for an ACCEPTANCE check_result, leaving it
  // indistinguishable from the null-dimension parity canary (both end up
  // {dimension: null, value: null, ...}). Carry check_kind/action/expected through
  // instead, distinctly shaped from an iteration entry.
  it('carries check_kind/action/expected through for an acceptance check_result, distinguishing it from the null-dimension parity canary', () => {
    const parsed = {
      id: 'scenario-05--Library-Report--authoring', title: 'Zero-iteration authoring', priority: 'P1',
      uses: [], steps: [{ action: 'Open for authoring' }], expected: 'authoring succeeds',
    }
    const checkResults = [
      {
        check_id: 'acc-1', unit_id: 'scenario-05--Library-Report--authoring', check_kind: 'acceptance',
        dimension: null, value: null, action: 'Save the report', expected: 'Report saves without error',
        status: 'fail', coverage_depth: 'master', evidence: 'save button disabled',
      },
    ]
    const rec = buildJoinRecord({
      scenarioId: 'scenario-05--Library-Report--authoring', status: 'fail', parsedScenario: parsed,
      result: {
        scenario_id: 'scenario-05--Library-Report--authoring', status: 'fail', steps_total: 1, steps_pass: 0,
        observations: [], errors: [], check_results: checkResults,
      },
      objects: OBJECTS_FIXTURE, env: ENV_FIXTURE, attemptsDirs: [],
    })
    expect(rec.checks).toEqual([
      { check_kind: 'acceptance', action: 'Save the report', expected: 'Report saves without error', status: 'fail', coverage_depth: 'master', evidence: 'save button disabled' },
    ])
  })
})

describe('buildSidecar — propagates per-check evidence (Task 8)', () => {
  it('each scenario record carries its checks[] through to the sidecar', () => {
    const checkResults = [
      { check_id: 'c1', unit_id: 'scenario-02', dimension: 'metric-data-type', value: 'Char', status: 'fail', coverage_depth: 'master', evidence: 'observed Char mismatch' },
    ]
    const sidecar = buildSidecar({
      runId: 'BCIN-8099',
      env: { url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary', user: 'mstr1' },
      taskScenarios: [{ id: 'scenario-02', status: 'fail' }],
      parsedById: new Map([['scenario-02', { id: 'scenario-02', title: 't', priority: 'P1', uses: [], steps: [{ action: 'a' }], expected: 'e' }]]),
      resultsById: new Map([['scenario-02', {
        scenario_id: 'scenario-02', status: 'fail', steps_total: 1, steps_pass: 0,
        observations: [], errors: [], check_results: checkResults,
      }]]),
      objects: OBJECTS_FIXTURE,
      attemptsDirsById: new Map([['scenario-02', []]]),
    })
    expect(sidecar.scenarios[0].checks).toEqual([
      { dimension: 'metric-data-type', value: 'Char', status: 'fail', coverage_depth: 'master', evidence: 'observed Char mismatch' },
    ])
  })
})

describe('buildSidecar', () => {
  it('buildSidecar preserves host identity while redacting credential values and secret URL components', () => {
    const sidecar = buildSidecar({
      runId: 'BCIN-8099',
      env: { url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary', user: 'mstr1', password: 'pw-fixture' },
      taskScenarios: [{ id: 'scenario-02', status: 'fail' }, { id: 'scenario-01', status: 'pass' }],
      parsedById: new Map([['scenario-02', { id: 'scenario-02', title: 't', priority: 'P1', uses: [], steps: [{ action: 'a' }], expected: 'e' }]]),
      resultsById: new Map([['scenario-02', {
        scenario_id: 'scenario-02', status: 'fail', steps_total: 1, steps_pass: 0,
        observations: ['leak ?authToken=SECRET123&x=1'], errors: [],
      }]]),
      objects: OBJECTS_FIXTURE,
      attemptsDirsById: new Map([['scenario-02', []]]),
    })
    expect(sidecar.run_id).toBe('BCIN-8099')
    expect(sidecar.counts).toEqual({ failed: 1, blocked: 0 })
    expect(sidecar.scenarios).toHaveLength(1) // pass excluded
    expect(JSON.stringify(sidecar)).toContain('labs.microstrategy.com')
    expect(JSON.stringify(sidecar)).not.toContain('SECRET123')
    expect(JSON.stringify(sidecar)).toContain('[REDACTED')
    expect(sidecar.environment).not.toHaveProperty('password')
    expect(Array.isArray(sidecar.scenarios[0].derived_objects)).toBe(true)
    // S5.2: a sidecar built without a Test objects table still carries the key, empty.
    expect(sidecar.test_objects).toEqual([])
  })

  // S5.2 (OD-S5-2): `test_objects[]` covers EVERY admitted scenario (not just fail/blocked)
  // and each dossier's uses[] is bindings-first in the live run-output sidecar.
  it('carries test_objects[] for all admitted scenarios alongside live report evidence', () => {
    const labUrl = 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/B7CA/906D1E304A42A1F05BAE2A93BB4907DE'
    const row = (unit_id) => ({
      unit_id, source_scenario_id: unit_id, alias: 'RPT_IntelligentCube', role: 'base', kind: 'strategy_object', object_type: 'report',
      title: 'RPT_IntelligentCube', object_id: '906D1E304A42A1F05BAE2A93BB4907DE', folder_path: '/Shared Reports/BCIN-8099',
      open_url: labUrl, source: 'created', identity_source: 'object_result', decision: null, status: 'created', resolved: true,
    })
    const sidecar = buildSidecar({
      runId: 'BCIN-8099',
      env: { url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary', user: 'mstr1' },
      taskScenarios: [{ id: 'scenario-02', status: 'fail' }, { id: 'scenario-01', status: 'pass' }],
      parsedById: new Map([['scenario-02', { id: 'scenario-02', title: 't', priority: 'P1', uses: [], steps: [{ action: 'a' }], expected: 'e' }]]),
      resultsById: new Map([['scenario-02', { scenario_id: 'scenario-02', status: 'fail', steps_total: 1, steps_pass: 0, observations: ['leak ?authToken=SECRET123'], errors: [] }]]),
      objects: OBJECTS_FIXTURE,
      attemptsDirsById: new Map([['scenario-02', []]]),
      testObjects: { rows: [row('scenario-01'), row('scenario-02')] },
    })
    expect(sidecar.test_objects.map((r) => r.unit_id)).toEqual(['scenario-01', 'scenario-02'])
    expect(sidecar.test_objects.every((r) => r.open_url === labUrl)).toBe(true)
    expect(sidecar.scenarios).toHaveLength(1)
    expect(sidecar.scenarios[0].uses).toHaveLength(1)
    expect(sidecar.scenarios[0].uses[0]).toMatchObject({ name: 'RPT_IntelligentCube', resolved: true, open_url: labUrl, source: 'created', identity_source: 'object_result', target_location: '/Shared Reports/BCIN-8099' })
    expect(sidecar.scenarios[0].uses[0].components).toBeDefined()
    expect(sidecar.environment.url).toBe('https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary')
    expect(sidecar.scenarios[0].observations).toEqual(['leak ?authToken=[REDACTED]'])
  })
})

describe('buildReproManifest', () => {
  it('targets qa-repro-reporter; task references sidecar + final_report.md; output_file set', () => {
    const m = buildReproManifest({ runDir: '/abs/run', sidecarPath: '/abs/run/reverification_data.json' })
    expect(m.requests[0].dispatch.agentName).toBe('qa-repro-reporter')
    expect(m.requests[0].dispatch.args.task).toContain('/abs/run/reverification_data.json')
    expect(m.requests[0].dispatch.args.task).toContain('final_report.md')
    expect(m.requests[0].dispatch.args.output_file).toBe('/abs/run/reverification_report.md')
    expect(m.requests[0].dispatch.args.output_format).toBe('markdown')
  })

  // P1: template reference must be an ABSOLUTE path (not a relative skills/... path)
  it('task string contains an absolute path ending in templates/reverification_report.md', () => {
    const m = buildReproManifest({ runDir: '/abs/run', sidecarPath: '/abs/run/reverification_data.json' })
    const task = m.requests[0].dispatch.args.task
    const templateRef = task.split('\n').find((l) => l.includes('reverification_report.md') && !l.includes('output_file') && !l.includes('Write the'))
    expect(templateRef).toBeDefined()
    // Must start with / (absolute) and end with templates/reverification_report.md
    const match = /`(\/[^`]+templates\/reverification_report\.md)`/.exec(templateRef)
    expect(match).not.toBeNull()
    expect(match[1]).toMatch(/^\//)
  })
})

import { makeRunDirFixture } from '../helpers/reproFixture.mjs'
import { makeV3RunDirFixture } from '../helpers/reproFixtureV3.mjs'
import { listAttemptsDirsForTest, buildV3ParsedScenarios } from '../../lib/run-reporting/reproReportBuilder.mjs'

describe('listAttemptsDirsForTest (ENOTDIR guard)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'attempts-guard-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  // P1: readdir on a non-directory (FILE where directory expected) must return [] not throw
  it('returns [] when the attempts path exists as a file (ENOTDIR), not throw', async () => {
    // Create a FILE at the path that would normally be the attempts directory
    writeFileSync(join(dir, 'attempts'), 'not a directory', 'utf8')
    const result = await listAttemptsDirsForTest(dir, 'attempts')
    expect(result).toEqual([])
  })

  it('returns [] when the attempts root does not exist', async () => {
    const result = await listAttemptsDirsForTest(dir, 'nonexistent-scenario')
    expect(result).toEqual([])
  })

  it('returns sorted attempt dirs when the path is valid', async () => {
    const base = join(dir, 'scenarios', 'scenario-11', 'attempts')
    mkdirSync(join(base, '2'), { recursive: true })
    mkdirSync(join(base, '10'), { recursive: true })
    mkdirSync(join(base, '1'), { recursive: true })
    const runDir = join(dir)
    // We need the full run dir + scenarioId pattern that listAttemptsDirsForTest uses
    const result = await listAttemptsDirsForTest(join(dir), 'scenario-11')
    expect(result).toEqual([
      'scenarios/scenario-11/attempts/1/screenshots',
      'scenarios/scenario-11/attempts/2/screenshots',
      'scenarios/scenario-11/attempts/10/screenshots',
    ])
  })
})

describe('runReproReport (edge I/O)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'repro-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('writes the sidecar + manifest when there are fail/blocked scenarios', async () => {
    const runDir = makeRunDirFixture(dir, {
      runId: 'BCIN-8099',
      scenarios: [
        { id: 'scenario-01', status: 'pass' },
        { id: 'scenario-11', status: 'fail' },
      ],
    })
    const { manifestPath, reportPath } = await runReproReport({ runId: 'BCIN-8099', runDir })
    expect(existsSync(join(runDir, 'reverification_data.json'))).toBe(true)
    expect(manifestPath).toBe(join(runDir, 'spawn_manifest_repro_report.json'))
    expect(existsSync(manifestPath)).toBe(true)
    expect(reportPath).toBe(join(runDir, 'reverification_report.md'))
    const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
    expect(sidecar.scenarios.map(s => s.scenario_id)).toEqual(['scenario-11']) // pass excluded
    expect(sidecar.scenarios[0].evidence.key.length).toBeGreaterThan(0)
  })

  it('does not emit a late stale failure after a newer generation committed', async () => {
    const id = 'scenario-11'
    const runDir = makeRunDirFixture(dir, {
      runId: 'BCIN-8099', scenarios: [{ id, status: 'fail' }],
    })
    const committed = { scenario_id: id, status: 'pass', observations: ['generation 2'] }
    writeFileSync(join(runDir, 'events.jsonl'), [
      { kind: 'scenario_start', stage: 'execution', id, attempt: 2 },
      {
        kind: 'scenario_end', stage: 'execution', id, attempt: 2,
        canonical_result_sha256: canonicalResultSha256(committed),
      },
    ].map((event) => JSON.stringify(event)).join('\n') + '\n')

    await runReproReport({ runId: 'BCIN-8099', runDir })
    const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
    expect(sidecar.counts).toEqual({ failed: 0, blocked: 1 })
    expect(sidecar.scenarios[0]).toMatchObject({ scenario_id: id, status: 'blocked' })
    expect(sidecar.scenarios[0].observations.join(' ')).not.toContain('flat attrs')
  })

  it('short-circuits with a one-line report and NO manifest when zero fail/blocked', async () => {
    const runDir = makeRunDirFixture(dir, {
      runId: 'BCIN-0000',
      scenarios: [{ id: 'scenario-01', status: 'pass' }],
    })
    const { manifestPath } = await runReproReport({ runId: 'BCIN-0000', runDir })
    expect(manifestPath).toBeNull()
    expect(existsSync(join(runDir, 'spawn_manifest_repro_report.json'))).toBe(false)
    const report = await readFile(join(runDir, 'reverification_report.md'), 'utf8')
    expect(report).toContain('No failed or blocked scenarios in this run.')
  })

  it('preserves the safe host and redacts secret observations on the on-disk sidecar', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    await runReproReport({ runId: 'BCIN-8099', runDir })
    const raw = await readFile(join(runDir, 'reverification_data.json'), 'utf8')
    expect(raw).not.toContain('LEAKME')
    expect(raw).toContain('authToken=[REDACTED]')
    expect(raw).not.toContain('pw-fixture')
    expect(raw).toContain('labs.microstrategy.com')
  })

  // F2: missing task.json must throw, not emit a zero-failure report
  it('throws a clear error when task.json is missing', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    unlinkSync(join(runDir, 'task.json'))
    await expect(runReproReport({ runId: 'BCIN-8099', runDir })).rejects.toThrow(/task\.json/)
  })

  // F2: corrupt task.json must throw, not emit a zero-failure report
  it('throws a clear error when task.json is corrupt JSON', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    writeFileSync(join(runDir, 'task.json'), '{not json', 'utf8')
    await expect(runReproReport({ runId: 'BCIN-8099', runDir })).rejects.toThrow(/task\.json/)
  })

  // F2: zero-failure still works when task.json is valid and genuinely empty
  it('still short-circuits with one-line report when task.json is valid and has zero fail/blocked', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-0000', scenarios: [{ id: 'scenario-01', status: 'pass' }] })
    const { manifestPath } = await runReproReport({ runId: 'BCIN-0000', runDir })
    expect(manifestPath).toBeNull()
    const report = await readFile(join(runDir, 'reverification_report.md'), 'utf8')
    expect(report).toContain('No failed or blocked scenarios in this run.')
  })

  // F2b: non-ENOENT read error on task.json must surface the real cause, not "not found"
  it('surfaces real read error (not "not found") when task.json path is a directory (EISDIR)', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    // Replace task.json with a directory of the same name to trigger EISDIR
    unlinkSync(join(runDir, 'task.json'))
    mkdirSync(join(runDir, 'task.json'))
    await expect(runReproReport({ runId: 'BCIN-8099', runDir })).rejects.toThrow(/Failed to read required file/)
    await expect(runReproReport({ runId: 'BCIN-8099', runDir })).rejects.not.toThrow(/Required file not found/)
  })

  // F3: unreadable test_progress.md when failures exist must throw
  it('throws a clear error when test_progress.md is missing and there are fail/blocked scenarios', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    unlinkSync(join(runDir, 'test_progress.md'))
    await expect(runReproReport({ runId: 'BCIN-8099', runDir })).rejects.toThrow(/test_progress\.md/)
  })

  // P1: ENOTDIR on attempts dir must NOT crash the report — report still completes and
  // galleryDir falls back to the key-derived dir (from result.json error screenshots) rather than throwing.
  it('completes without throwing when attempts path is a FILE (ENOTDIR) — report still written', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    // Replace the attempts directory with a FILE to trigger ENOTDIR on readdir
    const attemptsPath = join(runDir, 'scenarios', 'scenario-11', 'attempts')
    rmSync(attemptsPath, { recursive: true })
    writeFileSync(attemptsPath, 'I am a file not a dir', 'utf8')
    // Must complete without throwing — ENOTDIR is gracefully-degraded
    const { manifestPath } = await runReproReport({ runId: 'BCIN-8099', runDir })
    expect(manifestPath).not.toBeNull()
    const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
    const scenario = sidecar.scenarios.find(s => s.scenario_id === 'scenario-11')
    expect(scenario).toBeDefined()
    // The report completes; galleryDir may come from key screenshots (result.json) or be null;
    // critically it must NOT throw — just assert the scenario is present with a defined evidence object.
    expect(scenario.evidence).toBeDefined()
    expect(Array.isArray(scenario.evidence.key)).toBe(true)
  })

  // P1 review finding: a corrupted/ambiguous objects store must fail the
  // repro report build closed (OBJECTS_LAYOUT_AMBIGUOUS propagating), never
  // be swallowed into a silent zero-objects report. readObjectsManifest here
  // is the object-provisioning FACADE — it already resolves the benign
  // OBJECTS_MISSING case to null; only a genuine fail-closed condition
  // (both a legacy objects_to_create.json AND a canonical objects_to_create/
  // directory present) should ever reach the caller as a throw.
  it('throws OBJECTS_LAYOUT_AMBIGUOUS instead of silently reporting zero objects when the objects store is ambiguous', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-8099', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    // objects_to_create.json already exists (from the fixture) — adding the
    // canonical directory alongside it makes the on-disk layout ambiguous.
    mkdirSync(join(runDir, 'objects_to_create'), { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create', 'manifest.json'), '{}', 'utf8')

    let caught = null
    try {
      await runReproReport({ runId: 'BCIN-8099', runDir })
    } catch (err) {
      caught = err
    }
    expect(caught).toBeTruthy()
    expect(caught.code).toBe('OBJECTS_LAYOUT_AMBIGUOUS')
    // Never silently degraded to a zero-objects report.
    expect(existsSync(join(runDir, 'reverification_data.json'))).toBe(false)
  })

  // S5.2 (R3/R4, OD-S5-2): a v2 run whose scaffold wrote `**Fixture:**` and never a
  // `**Uses:**` block used to yield `uses: []` on every dossier (plan F5). The sidecar now
  // resolves from coverage_execution_manifest.checks[].fixture_name → aggregate/manifest →
  // env inventory (QA_STRATEGY_TEST_REPO_ROOT), and covers ALL admitted scenarios in
  // test_objects[] while retaining the live run-output environment context.
  it('runReproReport writes test_objects[] for every admitted scenario and bindings-resolved uses[] on fail/blocked dossiers for a v2 run whose progress has no Uses block', async () => {
    const runDir = makeRunDirFixture(dir, {
      runId: 'BCIN-8099', scenarios: [{ id: 'scenario-01', status: 'pass' }, { id: 'scenario-11', status: 'fail' }],
    })
    const progress = readFileSync(join(runDir, 'test_progress.md'), 'utf8').split('\n').filter((l) => !l.startsWith('**Uses:**')).join('\n')
    expect(progress).not.toContain('**Uses:**')
    writeFileSync(join(runDir, 'test_progress.md'), progress, 'utf8')
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 2,
      source_scenarios: [{ id: 'scenario-01', title: 'A passing scenario' }, { id: 'scenario-11', title: 'Cube parity' }],
      execution_units: [{ id: 'scenario-01', source_scenario_id: 'scenario-01' }, { id: 'scenario-11', source_scenario_id: 'scenario-11' }],
      checks: [
        { check_id: 'c1', unit_id: 'scenario-01', fixture_name: 'RPT_IntelligentCube' },
        { check_id: 'c2', unit_id: 'scenario-11', fixture_name: 'RPT_IntelligentCube' },
      ],
    }), 'utf8')
    writeFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), JSON.stringify({ status: 'valid', env_id: 'tec-l-test' }), 'utf8')
    const staleId = '11111111111111111111111111111111'
    const createdId = '22222222222222222222222222222222'
    const sourceId = '33333333333333333333333333333333'
    const labUrl = `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/${createdId}`
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'RPT_IntelligentCube', object_type: 'report', target_location: '/Shared Reports/BCIN-8099', object_id: staleId, result_path: 'objects/RPT_IntelligentCube/result.json' }],
      standalone_files: [],
    }), 'utf8')
    mkdirSync(join(runDir, 'objects', 'RPT_IntelligentCube'), { recursive: true })
    writeFileSync(join(runDir, 'objects', 'RPT_IntelligentCube', 'result.json'), JSON.stringify({ object_id: createdId, open_url: labUrl, folder_path: 'Shared Reports/BCIN-8099', source_oid: sourceId }), 'utf8')
    writeFileSync(join(runDir, 'test_objects_manifest.json'), JSON.stringify({ rows: [{
      alias: 'RPT_IntelligentCube', kind: 'clone', clone_of: 'RPT_Source', object_type: 'report',
      current: { object_id: staleId, folder_path: 'Shared Reports/BCIN-8099' }, target: { folder_path: 'Shared Reports/BCIN-8099' }, candidates: [],
    }] }), 'utf8')
    const repoRoot = join(dir, 'repo')
    mkdirSync(repoRoot, { recursive: true })
    await initializeInventory(repoRoot, 'tec-l-test', {
      env: { id: 'tec-l-test' }, scan_roots: [], last_scanned_at: null,
      objects: [],
    })
    const previous = process.env.QA_STRATEGY_TEST_REPO_ROOT
    process.env.QA_STRATEGY_TEST_REPO_ROOT = repoRoot
    try {
      await runReproReport({ runId: 'BCIN-8099', runDir })
    } finally {
      if (previous === undefined) delete process.env.QA_STRATEGY_TEST_REPO_ROOT
      else process.env.QA_STRATEGY_TEST_REPO_ROOT = previous
    }
    const raw = await readFile(join(runDir, 'reverification_data.json'), 'utf8')
    const sidecar = JSON.parse(raw)

    expect(sidecar.test_objects.map((r) => r.unit_id)).toEqual(['scenario-01', 'scenario-11'])
    expect(sidecar.test_objects.every((r) => r.open_url === labUrl)).toBe(true)
    expect(sidecar.test_objects[0]).toMatchObject({ alias: 'RPT_IntelligentCube', role: 'clone of RPT_Source', object_id: createdId, folder_path: '/Shared Reports/BCIN-8099', open_url: labUrl, identity_source: 'object_result', resolved: true })
    expect(sidecar.scenarios.map((s) => s.scenario_id)).toEqual(['scenario-11'])
    expect(sidecar.scenarios[0].uses).toHaveLength(1)
    expect(sidecar.scenarios[0].uses[0]).toMatchObject({ name: 'RPT_IntelligentCube', resolved: true, object_id: createdId, open_url: labUrl, target_location: '/Shared Reports/BCIN-8099', source_oid: sourceId, role: 'clone of RPT_Source', identity_source: 'object_result' })
    expect(sidecar.environment.url).toBe('https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary')
    expect(raw).not.toContain('LEAKME')
    expect(raw).toContain('authToken=[REDACTED]')
    expect(raw.split('labs.microstrategy.com').length - 1).toBe(5) // environment, dossier env, two test_objects rows, and one uses entry
  })

  // F5: blocked scenario is recorded correctly
  it('records a blocked scenario with status:blocked, 🚫 marker, and counts.blocked >= 1', async () => {
    const runDir = makeRunDirFixture(dir, {
      runId: 'BCIN-8099',
      scenarios: [
        { id: 'scenario-11', status: 'fail' },
        { id: 'scenario-79', status: 'blocked' },
      ],
    })
    const { manifestPath } = await runReproReport({ runId: 'BCIN-8099', runDir })
    expect(manifestPath).not.toBeNull()
    const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
    const blocked = sidecar.scenarios.find(s => s.scenario_id === 'scenario-79')
    expect(blocked).toBeDefined()
    expect(blocked.status).toBe('blocked')
    expect(sidecar.counts.blocked).toBeGreaterThanOrEqual(1)
    const blockedStep = blocked.steps.find(s => s.marker === '🚫')
    expect(blockedStep).toBeDefined()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Phase 2b — coverage-contract v3: Stage 8.6 (runReproReport) must work on a v3
// "enforce" run, which never creates test_progress.md. buildJoinRecord/buildSidecar
// stay unchanged; only parsedById's SOURCE changes for a v3 run — from parsed
// test_progress.md to the frozen coverage_execution_manifest.json's execution view
// (buildV3ExecutionView) + campaigns (for the real scenario_titles).
// ─────────────────────────────────────────────────────────────────────────────

const V3_MANIFEST_MINIMAL = {
  coverage_contract_version: 3,
  execution_contract_schema_version: 1,
  feature_id: 'BCIN-TEST',
  plan_sha256: 'deadbeef',
  campaigns: [
    {
      id: 'campaign_aaa11111', display_id: 'CMP-1', priority: 'P1', fixture: 'FIX_A',
      scenario_titles: ['Snapshot Type column shows correctly'],
      master: { surface: 'Library-Report', mode: 'consumption' },
      checks: [{ id: 'check_a1', action: 'Do the A thing', oracle: 'A thing works' }],
    },
    {
      id: 'campaign_bbb22222', display_id: 'CMP-2', priority: 'P2', fixture: 'FIX_B',
      scenario_titles: [],
      master: { surface: 'Library-Report', mode: 'authoring' },
      checks: [{ id: 'check_b1', action: 'Do the B thing', oracle: 'B thing works' }],
    },
  ],
  execution_units: [
    {
      unit_id: 'campaign_aaa11111:master', campaign_id: 'campaign_aaa11111', display_id: 'CMP-1:master',
      role: 'master', canary_kind: null, unlock_when: null, surface: 'Library-Report', mode: 'consumption',
      priority: 'P1', route: 'browser', fixture: 'FIX_A', check_ids: ['check_a1'], depends_on_campaigns: [],
      initial_status: 'pending',
    },
    {
      unit_id: 'campaign_bbb22222:master', campaign_id: 'campaign_bbb22222', display_id: 'CMP-2:master',
      role: 'master', canary_kind: null, unlock_when: null, surface: 'Library-Report', mode: 'authoring',
      priority: 'P2', route: 'browser', fixture: 'FIX_B', check_ids: ['check_b1'], depends_on_campaigns: [],
      initial_status: 'pending',
    },
  ],
  checks: [
    { check_id: 'check_a1', campaign_id: 'campaign_aaa11111', action: 'Do the A thing', oracle: 'A thing works' },
    { check_id: 'check_b1', campaign_id: 'campaign_bbb22222', action: 'Do the B thing', oracle: 'B thing works' },
  ],
}

describe('buildV3ParsedScenarios (pure — coverage-contract v3 parsedScenario source)', () => {
  it('derives title from campaign.scenario_titles, priority from the unit, and steps[].action from campaign checks via unit.check_ids', () => {
    const parsedById = buildV3ParsedScenarios(V3_MANIFEST_MINIMAL)
    const a = parsedById.get('campaign_aaa11111:master')
    expect(a.title).toBe('Snapshot Type column shows correctly')
    expect(a.priority).toBe('P1')
    expect(a.steps).toEqual([{ action: 'Do the A thing', description: 'Do the A thing → A thing works', expected: 'A thing works' }])
  })

  it('falls back to unit.display_id for title when campaign.scenario_titles is empty (never fabricates a title)', () => {
    const parsedById = buildV3ParsedScenarios(V3_MANIFEST_MINIMAL)
    const b = parsedById.get('campaign_bbb22222:master')
    expect(b.title).toBe('CMP-2:master')
  })

  it('leaves expected ABSENT and uses empty when the v3 manifest names no fixture', () => {
    const parsedById = buildV3ParsedScenarios(V3_MANIFEST_MINIMAL)
    const a = parsedById.get('campaign_aaa11111:master')
    expect(a.expected).toBeUndefined()
    expect(a.uses).toEqual([])
  })

  it('joins multiple scenario_titles with " | " rather than picking one arbitrarily', () => {
    const manifest = {
      ...V3_MANIFEST_MINIMAL,
      campaigns: [{ ...V3_MANIFEST_MINIMAL.campaigns[0], scenario_titles: ['Title one', 'Title two'] }],
    }
    const parsedById = buildV3ParsedScenarios(manifest)
    expect(parsedById.get('campaign_aaa11111:master').title).toBe('Title one | Title two')
  })
})

describe('runReproReport — coverage-contract v3 (no test_progress.md by design)', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'repro-v3-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  const V3_CAMPAIGNS = [
    { id: 'campaign_aaa11111', displayId: 'CMP-1', priority: 'P1', fixture: 'FIX_A', title: 'Snapshot Type column shows correctly', surface: 'Library-Report', mode: 'consumption', checkId: 'check_a1', action: 'Do the A thing', oracle: 'A thing works', status: 'fail', reason: 'product_assertion' },
    { id: 'campaign_bbb22222', displayId: 'CMP-2', priority: 'P2', fixture: 'FIX_B', title: 'Email Notification toggle hides fields', surface: 'Library-Report', mode: 'authoring', checkId: 'check_b1', action: 'Do the B thing', oracle: 'B thing works', status: 'blocked', reason: 'fixture' },
    { id: 'campaign_ccc33333', displayId: 'CMP-3', priority: 'P1', fixture: 'FIX_C', title: 'Passing snapshot canary', surface: 'Library-Report', mode: 'consumption', checkId: 'check_c1', action: 'Do the C thing', oracle: 'C thing works', status: 'pass' },
  ]

  // Case 1 — v3 fixture run resolves, writes the sidecar with one entry per
  // failed/blocked unit, and writes the spawn manifest, with NO test_progress.md
  // ever created (v3 "enforce" runs never create one by design).
  it('resolves and writes reverification_data.json + spawn_manifest_repro_report.json for a v3 run with no test_progress.md', async () => {
    const runDir = makeV3RunDirFixture(dir, { runId: 'BCIN-9001', campaigns: V3_CAMPAIGNS })
    expect(existsSync(join(runDir, 'test_progress.md'))).toBe(false)

    const { manifestPath, reportPath } = await runReproReport({ runId: 'BCIN-9001', runDir })
    expect(manifestPath).toBe(join(runDir, 'spawn_manifest_repro_report.json'))
    expect(existsSync(manifestPath)).toBe(true)
    expect(reportPath).toBe(join(runDir, 'reverification_report.md'))
    expect(existsSync(join(runDir, 'reverification_data.json'))).toBe(true)

    const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
    expect(sidecar.scenarios.map(s => s.scenario_id).sort()).toEqual(['campaign_aaa11111:master', 'campaign_bbb22222:master'])
    expect(sidecar.counts).toEqual({ failed: 1, blocked: 1 })

    const failEntry = sidecar.scenarios.find(s => s.scenario_id === 'campaign_aaa11111:master')
    expect(failEntry.status).toBe('fail')
    expect(failEntry.title).toBe('Snapshot Type column shows correctly')
    expect(failEntry.priority).toBe('P1')
    expect(failEntry.codes).toEqual(['OPERATION_ABSENT'])
    expect(failEntry.uses).toEqual([{ name: 'FIX_A', resolved: false }])
    expect(failEntry.expected).toBe('')
  })

  // Case 3 — a v3 run with ZERO failed/blocked scenarios still takes the existing
  // early-return path (never even looks at coverage_execution_manifest.json for this).
  it('short-circuits with the "No failed or blocked scenarios" report for a v3 run with zero fail/blocked units', async () => {
    const allPassCampaigns = V3_CAMPAIGNS.map(c => ({ ...c, status: 'pass', reason: undefined }))
    const runDir = makeV3RunDirFixture(dir, { runId: 'BCIN-9002', campaigns: allPassCampaigns })
    const { manifestPath, reportPath } = await runReproReport({ runId: 'BCIN-9002', runDir })
    expect(manifestPath).toBeNull()
    expect(existsSync(join(runDir, 'spawn_manifest_repro_report.json'))).toBe(false)
    const report = await readFile(reportPath, 'utf8')
    expect(report).toContain('No failed or blocked scenarios in this run.')
  })

  // Case 4 — a v3 run whose journal has a terminal blocked unit with reason
  // 'fixture' appears in the sidecar with status 'blocked'.
  it('a terminal blocked unit (journal reason "fixture") appears in the sidecar with status blocked and a 🚫 step marker', async () => {
    const runDir = makeV3RunDirFixture(dir, { runId: 'BCIN-9003', campaigns: V3_CAMPAIGNS })
    const journal = JSON.parse(await readFile(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8'))
    const blockedEvent = journal.events.find(e => e.unit_id === 'campaign_bbb22222:master')
    expect(blockedEvent.status).toBe('blocked')
    expect(blockedEvent.reason).toBe('fixture')

    const { manifestPath } = await runReproReport({ runId: 'BCIN-9003', runDir })
    expect(manifestPath).not.toBeNull()
    const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
    const blocked = sidecar.scenarios.find(s => s.scenario_id === 'campaign_bbb22222:master')
    expect(blocked).toBeDefined()
    expect(blocked.status).toBe('blocked')
    expect(sidecar.counts.blocked).toBe(1)
    const blockedStep = blocked.steps.find(s => s.marker === '🚫')
    expect(blockedStep).toBeDefined()
  })

  // v1/v2 regression pin, v3-detection variant: a run that DOES carry a
  // coverage_execution_manifest.json but with coverage_contract_version: 2 (not 3)
  // must NOT be misdetected as v3 — it still requires test_progress.md and still
  // throws the same message when that file is missing.
  it('a v2-manifest run (coverage_contract_version: 2) is never misdetected as v3 — still throws mentioning test_progress.md', async () => {
    const runDir = makeRunDirFixture(dir, { runId: 'BCIN-9004', scenarios: [{ id: 'scenario-11', status: 'fail' }] })
    unlinkSync(join(runDir, 'test_progress.md'))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 2, execution_units: [] }), 'utf8')
    await expect(runReproReport({ runId: 'BCIN-9004', runDir })).rejects.toThrow(/test_progress\.md/)
  })

  it('runReproReport writes a credential-free sidecar whose scenarios carry resolved uses and derived_objects', async () => {
    const objectId = 'CE96279168440DB5893D4AA70911AEEA'
    const copyOid = 'A7825FC4E9426ADFC0FD138BB6CF66CB'
    const runDir = makeV3RunDirFixture(dir, {
      runId: 'BCIN-S51',
      campaigns: [{
        id: 'campaign_s36add', displayId: 'CMP-S36', priority: 'P1', fixture: 'RPT_S36_AddRF',
        title: 'Add Report Filter', surface: 'Library-Report', mode: 'consumption',
        checkId: 'check_s36', action: 'Add RF', oracle: 'RF added', status: 'fail',
      }],
    })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{
        name: 'RPT_S36_AddRF', object_type: 'report', target_location: '/Shared Reports/BCIN-9446/',
        when_to_use: 'Exclusive File > Save clone', result_path: 'objects/RPT_S36_AddRF/result.json',
      }],
      standalone_files: [],
    }), 'utf8')
    mkdirSync(join(runDir, 'objects', 'RPT_S36_AddRF'), { recursive: true })
    writeFileSync(join(runDir, 'objects', 'RPT_S36_AddRF', 'result.json'), JSON.stringify({
      object_id: objectId,
      open_url: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/${objectId}/edit`,
      folder_path: 'Shared Reports/BCIN-9446',
      source_oid: '3F1269F1174613C42C4853BE491D0F98',
    }), 'utf8')
    const resultPath = join(runDir, 'scenarios', 'campaign_s36add:master', 'result.json')
    const priorResult = JSON.parse(readFileSync(resultPath, 'utf8'))
    writeFileSync(resultPath, JSON.stringify({
      ...priorResult,
      check_results: [{ evidence: { observed: { copyOid, copyName: 'S38_AddRF_USA_20260915T0112' } } }],
    }), 'utf8')

    const previousPass = process.env.QA_LIBRARY_ADMIN_PASS
    process.env.QA_LIBRARY_ADMIN_PASS = 'pw-fixture'
    try {
      await runReproReport({ runId: 'BCIN-S51', runDir })
    } finally {
      if (previousPass === undefined) delete process.env.QA_LIBRARY_ADMIN_PASS
      else process.env.QA_LIBRARY_ADMIN_PASS = previousPass
    }

    const raw = await readFile(join(runDir, 'reverification_data.json'), 'utf8')
    const sidecar = JSON.parse(raw)
    expect(sidecar.scenarios[0].uses[0].object_id).toBe(objectId)
    expect(sidecar.scenarios[0].derived_objects[0].provenance).toBe('inferred')
    expect(sidecar.environment).not.toHaveProperty('password')
    expect(raw).not.toContain('pw-fixture')
  })
})

// v1/v2 regression pin (case 2 of the phase 2b spec) — ALREADY COVERED by the
// pre-existing test above, 'throws a clear error when test_progress.md is missing
// and there are fail/blocked scenarios' (describe('runReproReport (edge I/O)')):
// it builds a v1/v2-style run (makeRunDirFixture — no coverage_execution_manifest.json
// at all), deletes test_progress.md, and asserts the throw still mentions
// test_progress.md. Reused as-is rather than duplicated.
