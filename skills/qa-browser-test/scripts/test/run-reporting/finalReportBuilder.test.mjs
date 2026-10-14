import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { buildFinalReportPrompt, buildFinalReportManifest, resolvePlannedScenarios } from '../../lib/run-reporting/finalReportBuilder.mjs'

const finalReportBuilderSource = new URL('../../lib/run-reporting/finalReportBuilder.mjs', import.meta.url)

describe('finalReportBuilder module boundary', () => {
  it('keeps the public report builder within the 200-line module gate', () => {
    const lineCount = readFileSync(finalReportBuilderSource, 'utf8').split('\n').length
    expect(lineCount).toBeLessThanOrEqual(200)
  })
})

const sampleResults = [
  { scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3, observations: ['o1'], lessons: [{ summary: 'lesson1' }] },
  { scenario_id: 'scenario-02', status: 'fail', steps_total: 4, steps_pass: 2, observations: ['fail-obs'], lessons: [] },
]

// Fix A1 (Task 2): the final report's Total/Pass/Fail/Blocked denominator must count
// manifest browser units for a v2 run, not raw task.scenarios.length — a truncated or
// stale projection must never make the report's totals undercount.
describe('resolvePlannedScenarios', () => {
  it('returns taskScenarios verbatim when manifest is null (v1 — byte-identical)', () => {
    const taskScenarios = [{ id: 'scenario-01', status: 'pass' }]
    expect(resolvePlannedScenarios({ manifest: null, taskScenarios })).toBe(taskScenarios)
  })

  const MANIFEST = {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
    execution_units: [
      { id: 'unit-A', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'unit-B', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
  }

  it('materializes a truncated taskScenarios array against the manifest for a v2 run — missing units seeded pending', () => {
    const taskScenarios = [{ id: 'unit-A', status: 'pass' }]
    const result = resolvePlannedScenarios({ manifest: MANIFEST, taskScenarios })
    expect(result.map((s) => s.id)).toEqual(['unit-A', 'unit-B'])
    expect(result.find((s) => s.id === 'unit-B').status).toBe('pending')
  })

  it('returns taskScenarios unchanged when it already exactly matches the manifest browser units', () => {
    const taskScenarios = [
      { id: 'unit-A', status: 'pass' },
      { id: 'unit-B', status: 'fail' },
    ]
    const result = resolvePlannedScenarios({ manifest: MANIFEST, taskScenarios })
    expect(result).toEqual(taskScenarios)
  })
})

describe('buildFinalReportPrompt', () => {
  it('limits scenario authority to named result fields and Product Defects detail to survivors', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
      scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
    })

    expect(prompt).toContain('status, step counts/details, errors[], observations[], and lessons')
    expect(prompt).toContain('product_defects.jsonl')
    expect(prompt).toContain('defect_candidates_triage.json')
    expect(prompt).toContain('counts and triage failures only')
    expect(prompt).toContain('must never read or treat defect_candidates[] as authoritative')
    expect(prompt).toContain('The admission-filtered `Per-scenario raw input` embedded below')
    expect(prompt).toContain('do not re-read mutable `scenarios/<scenario-id>/result.json` files')
    expect(prompt).toContain('Admission-filtered per-scenario raw input (use as ground truth)')
  })

  it('preserves a message-only admitted error and its failing component without raw-result rereads', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'MESSAGE-ONLY', runDir: '/runs/message-only',
      summary: { total: 1, pass: 0, fail: 1, blocked: 0 },
      scenarioResults: [{
        scenario_id: 'scenario-message-only', status: 'fail', steps_total: 1, steps_pass: 0,
        errors: [{
          code: 'OTHER', component: 'step-1',
          message: 'The save button removed the selected values',
        }],
        observations: [], lessons: [],
      }],
      outputFile: '/runs/message-only/final_report.md',
      strategyTestRunDir: '/runs/strategy-test',
    })
    const start = prompt.indexOf('### scenario-message-only — FAIL')
    const block = prompt.slice(start, prompt.indexOf('\n## Report evidence contract', start))

    expect(block).toContain(
      '{"code":"OTHER","component":"step-1","message":"The save button removed the selected values"}',
    )
    expect(block).not.toContain('"detail":""')
  })

  it('preserves a failed scenario with a null admitted error as a deterministic OTHER row', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'MALFORMED-ERROR', runDir: '/runs/malformed-error',
      summary: { total: 1, pass: 0, fail: 1, blocked: 0 },
      scenarioResults: [{
        scenario_id: 'scenario-malformed-error', status: 'fail', steps_total: 1, steps_pass: 0,
        errors: [null], observations: [], lessons: [],
      }],
      outputFile: '/runs/malformed-error/final_report.md',
      strategyTestRunDir: '/runs/strategy-test',
    })
    const start = prompt.indexOf('### scenario-malformed-error — FAIL')
    const block = prompt.slice(start, prompt.indexOf('\n## Report evidence contract', start))

    expect(block).toContain('### scenario-malformed-error — FAIL (0/1 steps)')
    expect(block).toContain('{"code":"OTHER","message":"Malformed admitted error entry: null"}')
  })

  it('renders the frozen execution scope and keeps excluded cases distinct from blocked', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-8194', runDir: '/abs/run',
      summary: { total: 2, pass: 1, fail: 0, blocked: 0, out_of_scope: 1 },
      scenarioResults: sampleResults, outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
      executionScope: { expression: 'priority:P0', selected_ids: ['p0'], excluded_ids: ['p1'] },
    })
    expect(prompt).toContain('Execution Scope')
    expect(prompt).toContain('priority:P0')
    expect(prompt).toContain('Out of scope: 1')
    expect(prompt).toContain('never classify excluded cases as blocked')
  })

  // S5.2 (R3): the pre-rendered Test objects table is embedded verbatim, immediately before
  // `## Per-Object Outcomes`, with a copy-verbatim instruction; a null/empty table renders
  // nothing (R6 compatibility — a v1 run's prompt is unchanged).
  it('embeds the pre-rendered Test objects table before Per-Object Outcomes and omits it when null', () => {
    const table = '## Test objects\n\n| Scenario | Alias | Role | Title | Object id | Folder | Open |\n|---|---|---|---|---|---|---|\n| u-1 | RPT_A | base (inventory) | RPT_A | AAAA | /Shared Reports/T | [open](https://h/app/P/AAAA) |\n'
    const base = {
      runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
      scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
    }
    const withTable = buildFinalReportPrompt({ ...base, testObjectsTable: table })
    const without = buildFinalReportPrompt(base)
    const note = '(The Test objects table above is pre-resolved from manifest bindings — copy it verbatim; never invent ids or URLs.)'

    expect(withTable).toContain(`\n${table}\n${note}\n## Per-Object Outcomes`)
    expect(withTable.match(/^## Test objects$/gm)).toHaveLength(1)
    expect(withTable.indexOf('## Test objects')).toBeGreaterThan(withTable.indexOf('## Verification Detail'))
    expect(withTable.indexOf('## Test objects')).toBeLessThan(withTable.indexOf('## Per-Object Outcomes'))
    expect(without).not.toContain('## Test objects')
    expect(without).not.toContain(note)
    expect(buildFinalReportPrompt({ ...base, testObjectsTable: '' })).toBe(without)
    expect(buildFinalReportPrompt({ ...base, testObjectsTable: null })).toBe(without)
  })

  // S5.1 (R1/R2): excluded units render ONCE, as the Excluded-by-scope block, and never as
  // a per-unit block in either the raw-input or the verification-evidence section (CI-1);
  // a unit whose title is known carries it in its raw-input heading.
  it('renders the scenario title in the raw-input heading and keeps out_of_scope units out of both per-unit sections', () => {
    const excluded = {
      scenario_id: 'scenario-03--Library-Report--authoring', status: 'out_of_scope', result_absent: true,
      steps_pass: 0, steps_total: 0, status_reason: { code: 'EXECUTION_SCOPE_EXCLUDED', detail: 'Excluded by frozen execution scope scenario-01' },
      observations: ['Scenario was excluded by the frozen execution scope; no result.json was expected.'],
    }
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-S5', runDir: '/abs/run',
      summary: { total: 3, pass: 1, fail: 1, blocked: 0, out_of_scope: 1 },
      scenarioResults: [...sampleResults, excluded], outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
      executionScope: { expression: 'scenario-01,scenario-02', selector: { kind: 'ids', value: ['scenario-01', 'scenario-02'] }, selected_ids: ['scenario-01', 'scenario-02'], excluded_ids: [excluded.scenario_id] },
      families: {
        unit_families: { 'scenario-01': 'scenario-01', 'scenario-02': 'scenario-02', [excluded.scenario_id]: 'scenario-03' },
        family_titles: { 'scenario-01': 'Metric formatting', 'scenario-02': null, 'scenario-03': 'Filters persist' },
        unit_titles: { 'scenario-01': 'Metric formatting', 'scenario-02': null, [excluded.scenario_id]: 'Filters persist' },
      },
    })

    expect(prompt).toContain('### scenario-01 — Metric formatting — PASS (3/3 steps)')
    expect(prompt).toContain('### scenario-02 — FAIL (2/4 steps)')
    expect(prompt.match(/^### scenario-03--/gm)).toBeNull()
    expect(prompt).not.toContain('EXECUTION_SCOPE_EXCLUDED')
    expect(prompt).toContain('- scenario-03 — Filters persist: 1 units excluded')
    expect(prompt).toContain('Out of scope: 1')
    // Placement: after the Summary sub-sections, immediately before the Matrix.
    expect(prompt).toMatch(/Cite `execution_scope\.json` as the authoritative frozen scope\.\n\n## Excluded by scope\n/)
    expect(prompt).toMatch(/1 units excluded\n## Pass \/ Fail \/ Blocked Matrix\n\(one row per SELECTED unit/)
    // The summarizer instruction for the verification section explains the missing blocks.
    expect(prompt).toContain('Units excluded by the frozen execution scope have no block here — they are listed once under "Excluded by scope" and must not be reported as "not executed".')
    const verification = prompt.slice(prompt.lastIndexOf('## Verification evidence per scenario'))
    expect(verification).toContain('### scenario-01 — PASS')
    expect(verification).not.toContain('scenario-03')
  })

  it('embeds run metadata, status counts, per-scenario breakdown, and the output_file path', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 2, pass: 1, fail: 1, blocked: 0 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).toContain('BCIN-2681')
    expect(prompt).toContain('Total: 2')
    expect(prompt).toContain('Pass: 1')
    expect(prompt).toContain('Fail: 1')
    expect(prompt).toContain('scenario-01')
    expect(prompt).toContain('scenario-02')
    expect(prompt).toContain('lesson1')
    expect(prompt).toContain('/abs/run/final_report.md')
  })

  // Phase 2a (BCIN-8194): a waived run-accounting gate must be LOUD in the customer-facing
  // report. A run that completed only because a human waived a gate is not the same as a
  // run that passed it, and the report is where that distinction has to survive.
  it('renders each applied gate waiver with its gate, reason and approver', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-8194',
      runDir: '/abs/run',
      summary: { total: 2, pass: 1, fail: 0, blocked: 1 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
      gateWaivers: [{
        gate: 'p0p1_fixture_block',
        reason: 'no Android client exists on tec-l-1183620',
        approved_by: 'qa-lead',
        waived_at: '2026-07-27T00:00:00.000Z',
      }],
    })
    expect(prompt).toContain('Waived Gates')
    expect(prompt).toContain('p0p1_fixture_block')
    expect(prompt).toContain('no Android client exists on tec-l-1183620')
    expect(prompt).toContain('qa-lead')
  })

  it('omits the waived-gates section entirely when no gate was waived', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 2, pass: 2, fail: 0, blocked: 0 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
      gateWaivers: [],
    })
    expect(prompt).not.toContain('Waived Gates')
  })

  // Phase 1c (BCIN-8194): knowledge_save skipping is how the run silently lost all
  // findings for days. A skip must be impossible to miss in the report.
  it('renders a loud warning with the reason when knowledge_save was skipped', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-8194',
      runDir: '/abs/run',
      summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
      knowledgeSaveSkipped: 'strategy-test run is unusable: directory does not exist',
    })
    expect(prompt).toContain('Knowledge Capture')
    expect(prompt).toContain('directory does not exist')
  })

  it('omits the knowledge-capture warning when knowledge_save was not skipped', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).not.toContain('Knowledge Capture')
  })

  it('adds one knowledge-save line with skipped count and reasons when findings were skipped', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
      promotionSummary: {
        promoted_count: 3,
        skipped_count: 2,
        skipped_by_reason: { not_non_obvious: ['f-4'], not_durable: ['f-5'] },
        force_promoted: [],
      },
    })
    const lines = prompt.split('\n').filter((line) => line.includes('Knowledge save skipped'))
    expect(lines).toEqual([
      '- Knowledge save skipped 2 findings (not_durable: 1; not_non_obvious: 1).',
    ])
  })

  it('labels cumulative promotions separately from latest-sync so they cannot be read as one total', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
      promotionSummary: {
        promoted_count: 1,
        latest_sync_promoted_count: 1,
        cumulative_promoted_count: 82,
        skipped_count: 0,
        skipped_by_reason: {},
        already_promoted: ['f-1'],
        force_promoted: [],
      },
    })
    const promotionLines = prompt.split('\n').filter((line) => line.startsWith('- Knowledge'))
    expect(promotionLines).toEqual(expect.arrayContaining([
      '- Knowledge promotions (cumulative, distinct finding_ids): 82',
      '- Knowledge promotions this latest sync (not the run total): 1',
    ]))
    expect(prompt).not.toContain('Knowledge save skipped')
    const cumulativeLine = promotionLines.find((line) => line.includes('cumulative'))
    const latestLine = promotionLines.find((line) => line.includes('latest sync'))
    expect(cumulativeLine).not.toBe(latestLine)
    expect(cumulativeLine).toContain('82')
    expect(latestLine).toContain('1')
    expect(latestLine).not.toContain('82')
  })

  it.each([undefined, null, { skipped_count: 0, skipped_by_reason: {} }])(
    'omits the knowledge-save skip line when the summary is %j',
    (promotionSummary) => {
      const prompt = buildFinalReportPrompt({
        runId: 'BCIN-2681',
        runDir: '/abs/run',
        summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
        scenarioResults: sampleResults,
        outputFile: '/abs/run/final_report.md',
        strategyTestRunDir: '/runs/strategy/abc',
        promotionSummary,
      })
      expect(prompt).not.toContain('Knowledge save skipped')
    },
  )

  it('treats an omitted gateWaivers argument as no waivers', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'BCIN-2681',
      runDir: '/abs/run',
      summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
      scenarioResults: sampleResults,
      outputFile: '/abs/run/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(prompt).not.toContain('Waived Gates')
  })
})

describe('buildFinalReportManifest', () => {
  it('targets qa-run-summarizer agent with the prompt and output_file in args', () => {
    const m = buildFinalReportManifest('/abs/run', 'PROMPT')
    expect(m.requests[0].dispatch.agentName).toBe('qa-run-summarizer')
    expect(m.requests[0].dispatch.args.task).toBe('PROMPT')
    expect(m.requests[0].dispatch.args.output_file).toBe('/abs/run/final_report.md')
    expect(m.requests[0].dispatch.args.output_format).toBe('markdown')
  })
})


describe('buildFinalReportPrompt — strategyTestRunDir', () => {
  it('embeds the strategy-test run dir cost-report path in the prompt', () => {
    const out = buildFinalReportPrompt({
      runId: 'X', runDir: '/run/x', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
      scenarioResults: [], outputFile: '/run/x/final_report.md',
      strategyTestRunDir: '/runs/strategy/abc',
    })
    expect(out).toContain('/runs/strategy/abc/cost_report.json')
    expect(out).not.toContain('lessons_learned.md')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildFinalReportPrompt({
      runId: 'X', runDir: '/run/x', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
      scenarioResults: [], outputFile: '/run/x/final_report.md',
    })).toThrow('strategyTestRunDir is required')
  })
})

describe('buildFinalReportPrompt — cost-tracking inputs', () => {
  const baseArgs = {
    runId: 'R1',
    runDir: '/tmp/runs/R1',
    summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [],
    outputFile: '/tmp/runs/R1/final_report.md',
    strategyTestRunDir: '/tmp/strategy-test/runs/R1',
  }

  it('includes phase_events_path pointing at events.jsonl', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/runs/R1/events.jsonl')
  })

  it('includes run_usage_path pointing at run_usage.json', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/runs/R1/run_usage.json')
  })

  it('includes strategy_test_cost_report_path under the strategy-test run dir', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/strategy-test/runs/R1/cost_report.json')
  })

  it('lists per-stage candidate usage files as immutable snapshot paths, when available', () => {
    const prompt = buildFinalReportPrompt({
      ...baseArgs,
      progressSnapshotPath: '/tmp/runs/R1/derived/test_progress.abc123.md',
      reviewSnapshotPath: '/tmp/runs/R1/derived/review_result.def456.md',
    })
    expect(prompt).toContain('/tmp/runs/R1/derived/test_progress.abc123.md')
    expect(prompt).toContain('/tmp/runs/R1/derived/review_result.def456.md')
  })

  // Boundary (Task 5): never point the summarizer at the mutable root artifact names —
  // and degrade to an explicit unavailability note, not a silent omission, when no
  // snapshot was materialized.
  it('never references the mutable root test_progress.md / review_result.md, and degrades gracefully when snapshots are unavailable', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).not.toMatch(/[`'"]test_progress\.md[`'"]/)
    expect(prompt).not.toMatch(/[`'"]review_result\.md[`'"]/)
    expect(prompt).toContain('progress snapshot unavailable')
    expect(prompt).toContain('review snapshot unavailable')
  })

  it('points Cost Summary at the pre-written QBT snapshot and does not recompute', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/runs/R1/cost_report.json')
    expect(prompt).toContain('/tmp/runs/R1/cost_report.md')
    expect(prompt).not.toMatch(/collectUsageReportsWithFallback/)
    expect(prompt).not.toMatch(/aggregateEvents/)
    expect(prompt).toMatch(/copy|already-written|snapshot/i)
  })

  it('requires a Cost Summary section in the report template', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('## Cost Summary')
  })

  it('still works when costReportAvailable is false (graceful degradation)', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, costReportAvailable: false })
    expect(prompt).toContain('cost_report.json unavailable')
    expect(prompt).toContain('## Cost Summary')
  })

  it('emits exactly one unavailability note when costReportAvailable is false', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, costReportAvailable: false })
    const occurrences = (prompt.match(/cost_report\.json unavailable/g) || []).length
    expect(occurrences).toBe(1)
  })

  it('does not reference the cost report as available when costReportAvailable is false', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, costReportAvailable: false })
    expect(prompt).not.toContain('see strategy-test cost report above')
  })

  it('labels the nested strategy-test cost report as knowledge-session, not billed browser time', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('/tmp/strategy-test/runs/R1/cost_report.json')
    expect(prompt).toMatch(/knowledge-session|nested/i)
    expect(prompt).toMatch(/not billed browser time/i)
  })

  it('includes the estimated-tokens preamble noting ~4 chars/token and ±30% accuracy', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toMatch(/estimated from prompt \+ response character length/)
    expect(prompt).toMatch(/±30%/)
  })

  it('requires the Cost Summary table to include a USD est. column', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toMatch(/USD est\./)
  })

  it('notes that cache_read and cache_creation are unmeasured (0) under estimator mode', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toMatch(/cache_read.*0|cache columns read 0/i)
  })
})

it('points the report agent at scenarios/<id>/result.json paths', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
    scenarioResults: [{ scenario_id: 'scenario-01', status: 'pass', steps_pass: 3, steps_total: 3 }],
    outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
  })
  expect(prompt).toMatch(/scenarios\/<scenario-id>\/result\.json/)
  expect(prompt).not.toMatch(/scenario_result_/)
})

it('does not let the report agent bypass the committed object snapshot', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
  })
  expect(prompt).not.toMatch(/^- .*objects\/<name>\/result\.json/m)
  expect(prompt).toContain('do not infer object outcomes from mutable per-unit files')
})

it('asks the agent to emit a Per-Object Outcomes section listing partial/failed objects', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
  })
  expect(prompt).toMatch(/## Per-Object Outcomes/)
  expect(prompt).toMatch(/partial|failed/)
  expect(prompt).not.toMatch(/[`'"]objects_to_create\.json[`'"]/)
})

// Checklist 2 / Task 7 (release, fix A4) — Per-Object Outcomes must instruct the
// summarizer to surface component-level outcomes (not just the object-level status) for a
// partial/failed object, and to label un-backed cached claims as advisory.
it('extends Per-Object Outcomes to instruct a component table + advisory labeling for partial/failed objects', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
  })
  const section = prompt.slice(prompt.indexOf('## Per-Object Outcomes'), prompt.indexOf('## Cost Summary'))
  expect(section).toMatch(/components\[\]/)
  expect(section).toMatch(/verified field/i)
  expect(section).toMatch(/observed value/i)
  expect(section).toMatch(/evidence ref/i)
  expect(section).toContain('advisory — no live evidence')
})

// Task 4, Part D (BCIN-8194 Phase 3a) — the Per-Object Outcomes prompt section must teach
// the report-writing agent about out_of_scope objects: never list them under partial/failed,
// state affirmatively that they are descoped-as-stale (not a defect / not a test failure),
// and the "all objects created cleanly" all-clear must also fire when every non-created
// object is out_of_scope (never deny the all-clear to a run where the only non-created
// objects are correctly-descoped stale bindings).
describe('buildFinalReportPrompt — Per-Object Outcomes: out_of_scope objects (Task 4, Part D)', () => {
  it('instructs the agent that out_of_scope objects are never listed under partial/failed and are descoped-as-stale, not a defect', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
      scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
    })
    const section = prompt.slice(prompt.indexOf('## Per-Object Outcomes'), prompt.indexOf('## Cost Summary'))
    expect(section).toMatch(/out_of_scope/)
    expect(section).toMatch(/never (?:be )?list(?:ed)?/i)
    expect(section).toMatch(/descoped.as.stale/i)
    expect(section).not.toMatch(/out_of_scope objects? (?:are|is) a (?:defect|test failure)/i)
  })

  it('updates the all-clear condition to also fire when every non-created object is out_of_scope', () => {
    const prompt = buildFinalReportPrompt({
      runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
      scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
    })
    const section = prompt.slice(prompt.indexOf('## Per-Object Outcomes'), prompt.indexOf('## Cost Summary'))
    expect(section).toMatch(/All Stage 5 objects[\s\S]*?created cleanly\./)
    // The all-clear condition wording itself must reference out_of_scope, so a run where
    // everything is created-or-out_of_scope is not reported as if something is outstanding.
    expect(section).toMatch(/created.{0,40}out_of_scope|out_of_scope.{0,40}created/is)
  })
})

it('references the immutable objects-manifest snapshot path when materialized', () => {
  const prompt = buildFinalReportPrompt({
    runId: 'R', runDir: '/runs/R', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [], outputFile: '/runs/R/final_report.md', strategyTestRunDir: '/st',
    objectsSnapshotPath: '/runs/R/derived/objects_to_create.abc123.json',
  })
  expect(prompt).toContain('/runs/R/derived/objects_to_create.abc123.json')
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 003 — Product Defects report-only section
// ─────────────────────────────────────────────────────────────────────────────

describe('buildFinalReportPrompt — Product Defects section', () => {
  const baseArgs = {
    runId: 'R1',
    runDir: '/tmp/runs/R1',
    summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
    scenarioResults: [],
    outputFile: '/tmp/runs/R1/final_report.md',
    strategyTestRunDir: '/tmp/strategy-test/runs/R1',
  }

  it('prompt contains "Product Defects"', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('Product Defects')
  })

  it('prompt contains "report-only"', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('report-only')
  })

  it('prompt references the Stage 8 candidate-triage artifact', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toContain('defect_candidates_triage.json')
  })

  it('distinguishes raw, removed, surviving and failed candidate triage in the report contract', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).toMatch(/raw candidates/i)
    expect(prompt).toMatch(/allowlist.*dedup/i)
    expect(prompt).toMatch(/surviving product-defect candidates/i)
    expect(prompt).toMatch(/triage failures/i)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 8 — coverage-contract v2 status + evidence-per-(dimension, value) sections
// ─────────────────────────────────────────────────────────────────────────────

describe('buildFinalReportPrompt — coverage status + evidence (Task 8)', () => {
  const baseArgs = {
    runId: 'R1',
    runDir: '/tmp/runs/R1',
    summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
    scenarioResults: [],
    outputFile: '/tmp/runs/R1/final_report.md',
    strategyTestRunDir: '/tmp/strategy-test/runs/R1',
  }

  const COVERAGE_STATUS = {
    status: 'pass_with_parity',
    counts: {
      source_scenarios: 1, browser_units: 2, unsupported_units: 0,
      master_checks: 1, master_pass: 1, parity_canaries: 1, parity_canaries_pass: 1,
      conditional_total: 1, conditional_activated: 0, conditional_activated_pass: 0,
      setup_steps_total: 2, setup_steps_done: 2,
    },
    review_waived: false,
  }

  const CHECK_RESULTS = [
    { check_id: 'c1', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', status: 'pass', coverage_depth: 'master', evidence: 'observed Date OK' },
    { check_id: 'c2', unit_id: 'scenario-01--Library-Report--consumption', dimension: 'metric-data-type', value: 'Date', status: 'pass', coverage_depth: 'secondary', evidence: 'observed parity OK' },
  ]

  it('omits coverage sections entirely when coverageStatus is not passed (v1 backward compat)', () => {
    const prompt = buildFinalReportPrompt(baseArgs)
    expect(prompt).not.toContain('## Coverage Status')
    expect(prompt).not.toContain('## Coverage Evidence')
  })

  it('renders the overall coverage status distinctly for pass_with_parity', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS })
    expect(prompt).toContain('## Coverage Status')
    expect(prompt).toMatch(/pass_with_parity/)
  })

  it('renders partial distinctly from pass', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: { ...COVERAGE_STATUS, status: 'partial' } })
    expect(prompt).toMatch(/partial/i)
    expect(prompt).not.toMatch(/\*\*Overall:\*\*\s*PASS\b/)
  })

  it('surfaces review_waived as a visible qualification', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: { ...COVERAGE_STATUS, review_waived: true } })
    expect(prompt).toMatch(/review.waiver|review_waived/i)
  })

  it('links each check evidence pointer against its (dimension, value)', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS, checkResults: CHECK_RESULTS })
    expect(prompt).toContain('## Coverage Evidence by (dimension, value)')
    expect(prompt).toContain('(metric-data-type, Date)')
    expect(prompt).toContain('observed Date OK')
    expect(prompt).toContain('observed parity OK')
  })

  it('omits the evidence section when checkResults is empty', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS, checkResults: [] })
    expect(prompt).not.toContain('## Coverage Evidence')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 8 (fix A3 part 3) — the evidence section previously dropped every entry
// with dimension/value == null, which silently ate BOTH the null/null parity-canary
// row (correctly dropped) AND every acceptance check_result (dimension/value are
// undefined, not present at all — incorrectly dropped too). Distinguish by
// check_kind, never by null-ness: acceptance rows render `action → expected`;
// the null/null parity canary keeps being dropped; totals count both kinds.
// ─────────────────────────────────────────────────────────────────────────────
describe('buildFinalReportPrompt — acceptance-check evidence rows (Task 8)', () => {
  const baseArgs = {
    runId: 'R1',
    runDir: '/tmp/runs/R1',
    summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
    scenarioResults: [],
    outputFile: '/tmp/runs/R1/final_report.md',
    strategyTestRunDir: '/tmp/strategy-test/runs/R1',
  }

  const COVERAGE_STATUS = {
    status: 'pass_with_parity',
    counts: {
      source_scenarios: 1, browser_units: 2, unsupported_units: 0,
      master_checks: 1, master_pass: 1, parity_canaries: 1, parity_canaries_pass: 1,
      conditional_total: 0, conditional_activated: 0, conditional_activated_pass: 0,
      setup_steps_total: 1, setup_steps_done: 1,
    },
    review_waived: false,
  }

  const ACCEPTANCE_RESULTS = [
    {
      check_id: 'acc-click-run', check_kind: 'acceptance', unit_id: 'scenario-05--Library-Report--authoring',
      action: 'Click Run', expected: 'The dossier renders the filtered grid', status: 'pass',
      coverage_depth: 'master', evidence: 'observed grid rendered',
    },
    // The pre-existing null/null parity canary — MUST still be dropped, distinguished
    // by check_kind (iteration), not by its null dimension/value.
    {
      check_id: 'iter-null-canary', check_kind: 'iteration', unit_id: 'scenario-05--Library-Report--consumption',
      dimension: null, value: null, status: 'pass', coverage_depth: 'secondary', evidence: 'parity ok',
    },
  ]

  it('renders an acceptance check_result as "action → expected" with its status and evidence', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS, checkResults: ACCEPTANCE_RESULTS })
    expect(prompt).toContain('## Coverage Evidence by (dimension, value)')
    expect(prompt).toContain('Click Run → The dossier renders the filtered grid')
    expect(prompt).toContain('observed grid rendered')
  })

  it('still drops the null-dimension parity-canary row — distinguished by check_kind, not null-ness', () => {
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS, checkResults: ACCEPTANCE_RESULTS })
    expect(prompt).not.toContain('parity ok')
    expect(prompt).not.toContain('(null, null)')
  })

  it('renders the section (not omitted) when the ONLY check_results are acceptance-kind, even though every one has dimension/value == null', () => {
    const onlyAcceptance = [ACCEPTANCE_RESULTS[0]]
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS, checkResults: onlyAcceptance })
    expect(prompt).toContain('## Coverage Evidence by (dimension, value)')
  })

  it('omits the section entirely when every check_result is the null-dimension parity canary (nothing left to render)', () => {
    const onlyCanary = [ACCEPTANCE_RESULTS[1]]
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS, checkResults: onlyCanary })
    expect(prompt).not.toContain('## Coverage Evidence')
  })

  it('renders both an iteration (dimension, value) row and an acceptance row together — totals include both kinds', () => {
    const mixed = [
      { check_id: 'c1', check_kind: 'iteration', unit_id: 'u1', dimension: 'metric-data-type', value: 'Date', status: 'pass', evidence: 'iteration evidence' },
      ACCEPTANCE_RESULTS[0],
    ]
    const prompt = buildFinalReportPrompt({ ...baseArgs, coverageStatus: COVERAGE_STATUS, checkResults: mixed })
    expect(prompt).toContain('(metric-data-type, Date)')
    expect(prompt).toContain('iteration evidence')
    expect(prompt).toContain('Click Run → The dossier renders the filtered grid')
    expect(prompt).toContain('observed grid rendered')
  })
})

// ---------------------------------------------------------------------------
// The Verification Detail section.
//
// The report said WHAT each scenario concluded and never HOW it was checked.
// `## Per-Scenario Detail` is one prose line per scenario, and the prompt's own
// Rules said "Keep section bodies concise (~3-6 lines each)" and "Aggregate, do
// not transcribe" — so it actively forbade the detail a reader needs to trust a
// pass.
//
// Meanwhile the substrate was already on disk and unused: every scenario's
// result.json carries `check_results[]` with an expected value, a status, prose
// evidence and screenshot paths. Only a `(dimension, value)` roll-up of it
// reached the report.
//
// The block is built HERE, in code, and handed to the summarizer as ground truth
// — the same discipline formatCoverageEvidenceSection follows. An agent asked to
// compose these rows from raw files would be inventing the one thing a reader
// checks.
const verificationScenario = (over = {}) => ({
  scenario_id: 'campaign_a:master',
  status: 'pass',
  steps_total: 2,
  steps_pass: 2,
  observations: [],
  ...over,
})

const promptWith = (over = {}) => buildFinalReportPrompt({
  runId: 'BCIN-8194',
  runDir: '/abs/run',
  summary: { total: 1, pass: 1, fail: 0, blocked: 0 },
  scenarioResults: [verificationScenario()],
  outputFile: '/abs/run/final_report.md',
  strategyTestRunDir: '/runs/strategy/abc',
  ...over,
})

describe('buildFinalReportPrompt — Verification Detail', () => {
  it('asks for the section by name, so the summarizer cannot omit it', () => {
    expect(promptWith()).toContain('## Verification Detail')
  })

  // The rule that forbade this. It has to be scoped rather than deleted: the rest
  // of the report should still be readable in five minutes.
  it('exempts the section from the concise-bodies rule it would otherwise violate', () => {
    const prompt = promptWith()
    expect(prompt).toMatch(/Verification Detail[\s\S]*(exempt|except|not).{0,80}concise|concise[\s\S]{0,200}except.{0,80}Verification Detail/i)
  })

  it('renders one row per recorded verification, with its method', () => {
    const prompt = promptWith({
      scenarioResults: [verificationScenario({
        verification: [
          { step: 'Email Notification defaults ON', method: 'dom_probe', expected: 'aria-checked=true', observed: 'aria-checked=true', status: 'pass', evidence: 'button[role=switch] on the DELIVERY panel' },
          { step: 'delivery arrives unsuppressed', method: 'mailpit', expected: '1 message for mstr1', observed: '1 message', status: 'pass' },
        ],
      })],
    })
    expect(prompt).toContain('Email Notification defaults ON')
    expect(prompt).toContain('dom_probe')
    expect(prompt).toContain('mailpit')
    expect(prompt).toContain('aria-checked=true')
  })

  // The retro-capable half: runs already on disk have no `verification[]`, and
  // their check_results are the only record of what was actually checked.
  it('falls back to check_results for a run whose executor recorded no verification', () => {
    const prompt = promptWith({
      checkResults: [{
        check_id: 'check_d72c3edb',
        source_scenario_id: 'campaign_a:master',
        unit_id: 'campaign_a:master',
        check_kind: 'acceptance',
        action: 'resize to 1024x500',
        expected: 'object browser stays scrollable',
        status: 'pass',
        evidence: 'clientHeight=192 vs scrollHeight=335',
        screenshots: ['006-short-height-1024x500.png'],
      }],
    })
    expect(prompt).toContain('check_d72c3edb')
    expect(prompt).toContain('object browser stays scrollable')
    expect(prompt).toContain('clientHeight=192 vs scrollHeight=335')
    expect(prompt).toContain('006-short-height-1024x500.png')
  })

  // A method nobody recorded must READ as unrecorded. Inferring "automated" from
  // the shape of a check would put a claim about how the work was done into a
  // customer-facing report on no evidence at all.
  it('says the method is not recorded rather than guessing it', () => {
    const prompt = promptWith({
      checkResults: [{
        check_id: 'check_1', source_scenario_id: 'campaign_a:master', unit_id: 'campaign_a:master',
        check_kind: 'acceptance', action: 'a', expected: 'b', status: 'pass', evidence: 'c',
      }],
    })
    expect(prompt).toMatch(/method not recorded/)
  })

  it('scopes each scenario to its own checks', () => {
    const prompt = promptWith({
      scenarioResults: [verificationScenario(), verificationScenario({ scenario_id: 'campaign_b:master' })],
      checkResults: [
        { check_id: 'check_for_a', source_scenario_id: 'campaign_a:master', unit_id: 'campaign_a:master', status: 'pass', expected: 'A holds', evidence: 'ea' },
        { check_id: 'check_for_b', source_scenario_id: 'campaign_b:master', unit_id: 'campaign_b:master', status: 'fail', expected: 'B holds', evidence: 'eb' },
      ],
    })
    const sectionStart = prompt.lastIndexOf('## Verification evidence per scenario')
    const aAt = prompt.indexOf('check_for_a', sectionStart)
    const bAt = prompt.indexOf('check_for_b', sectionStart)
    const bScenarioAt = prompt.indexOf('campaign_b:master', sectionStart)
    expect(aAt).toBeGreaterThan(-1)
    expect(bAt).toBeGreaterThan(bScenarioAt)
  })

  // Silence is the failure mode this whole section exists to remove: a scenario
  // with nothing recorded must SAY nothing was recorded, not vanish from the list.
  it('names a scenario that recorded no verification at all', () => {
    const prompt = promptWith({
      scenarioResults: [verificationScenario({ scenario_id: 'campaign_bare:master' })],
    })
    expect(prompt).toContain('campaign_bare:master')
    expect(prompt).toMatch(/no verification (was )?recorded/i)
  })

  it('prefers the recorded verification over the check fallback when both exist', () => {
    const prompt = promptWith({
      scenarioResults: [verificationScenario({
        verification: [{ step: 'the real step', method: 'network_payload', expected: 'sendContentAs set', status: 'pass' }],
      })],
      checkResults: [{ check_id: 'check_x', source_scenario_id: 'campaign_a:master', unit_id: 'campaign_a:master', status: 'pass', expected: 'e', evidence: 'v' }],
    })
    expect(prompt).toContain('the real step')
    expect(prompt).toContain('network_payload')
    // Scoped to the ground-truth BLOCK: the phrase also appears in the section's own
    // instructions, where it is telling the summarizer what to do with it.
    // lastIndexOf, not indexOf: the section's instructions NAME this heading, so the
    // first occurrence is prose about the block rather than the block itself.
    const block = prompt.slice(prompt.lastIndexOf('## Verification evidence per scenario'))
    expect(block).not.toMatch(/method not recorded/)
    expect(block).not.toContain('check_x')
  })

  // A pipe in prose would open an extra column and shift every later cell one
  // place right, so the row after it describes a different check.
  it('escapes a pipe in evidence prose rather than breaking the table', () => {
    const prompt = promptWith({
      scenarioResults: [verificationScenario({
        verification: [{ step: 'a | b', method: 'dom_probe', expected: 'c | d', status: 'pass', evidence: 'e | f' }],
      })],
    })
    expect(prompt).toContain('a \\| b')
    expect(prompt).toContain('e \\| f')
  })
})

// The section reported BCIN-8194's gap as 21 of 23 scenarios "recorded nothing".
// SEVEN of those 21 never ran at all — synthesizeMissingResults invented them so
// the report's Total counts every PLANNED scenario, and it already knows exactly
// why each one has nothing: a dormant canary whose master never passed, a
// scheduling block, or an executor that produced no result.json. Telling a reader
// that such a scenario "recorded no verification" reads as a negligent executor,
// which overstates the executor gap by a third and points blame at the wrong
// place. The real gap is 14 of the 16 that actually ran.
describe('buildFinalReportPrompt — Verification Detail, a scenario that never ran', () => {
  const block = (prompt) => prompt.slice(prompt.lastIndexOf('## Verification evidence per scenario'))
  const absent = (over = {}) => verificationScenario({ result_absent: true, ...over })

  it('says a dormant canary never ran, and names what it was waiting on', () => {
    const section = block(promptWith({
      scenarioResults: [absent({
        scenario_id: 'campaign_74b986fd:canary:mandatory:Library-Subscription:consumption',
        status: 'conditional',
        status_reason: 'never unlocked — master campaign_74b986fd:master did not pass',
      })],
    }))

    expect(section).toMatch(/not executed/)
    expect(section).toContain('never unlocked — master campaign_74b986fd:master did not pass')
    // The executor-gap sentence is the specific thing that must NOT appear: this
    // scenario had no executor to record anything.
    expect(section).not.toMatch(/no verification was recorded/)
  })

  it('says so for a scenario that produced no result.json', () => {
    const section = block(promptWith({
      scenarioResults: [absent({ scenario_id: 'campaign_f07c2e0a:master', status: 'blocked', status_reason: 'no result.json produced' })],
    }))

    expect(section).toMatch(/not executed/)
    expect(section).toContain('no result.json produced')
    expect(section).not.toMatch(/no verification was recorded/)
  })

  // isSchedulingBlocked's branch carries a STRUCTURED reason ({code, detail}),
  // unlike the other two. Interpolating an object renders "[object Object]" —
  // which names nothing and is exactly the kind of unreadable filler this section
  // exists to replace.
  it('renders a structured status_reason as JSON rather than [object Object]', () => {
    const section = block(promptWith({
      scenarioResults: [absent({
        scenario_id: 'campaign_x:master',
        status: 'blocked',
        status_reason: { code: 'DEPENDENCY_UNMET', detail: { producer: 'campaign_w:master' } },
      })],
    }))

    expect(section).toContain('DEPENDENCY_UNMET')
    expect(section).not.toContain('[object Object]')
  })

  // The distinction has to survive a scenario that ran: a real executor result is
  // never marked absent, and must keep the sentence that names the executor gap.
  it('leaves a scenario that DID run with the executor-gap sentence', () => {
    const section = block(promptWith({
      scenarioResults: [verificationScenario({ scenario_id: 'campaign_ran:master' })],
    }))

    expect(section).toMatch(/no verification was recorded/)
    expect(section).not.toMatch(/not executed/)
  })
})

// The shape BCIN-8194 actually has on disk, and the one a first draft of this
// section dropped entirely: check_results living in the scenario's OWN result.json
// with NO source_scenario_id and NO unit_id. Their attribution is the file they are
// in, so matching them by field renders "nothing recorded" for precisely the two
// scenarios that carried the most evidence.
describe('buildFinalReportPrompt — Verification Detail, per-scenario check_results', () => {
  const block = (prompt) => prompt.slice(prompt.lastIndexOf('## Verification evidence per scenario'))

  it('renders a scenario\'s own check_results even with no attribution fields', () => {
    const prompt = promptWith({
      scenarioResults: [verificationScenario({
        scenario_id: 'campaign_c22ad905:master',
        check_results: [{
          check_id: 'check_d72c3edb',
          status: 'pass',
          evidence: 'objectBrowserContainer stayed scrollable at 1024x500 (clientHeight=192 vs scrollHeight=335)',
          screenshots: ['006-short-height-1024x500.png'],
        }],
      })],
    })
    const section = block(prompt)
    expect(section).toContain('check_d72c3edb')
    expect(section).toContain('clientHeight=192 vs scrollHeight=335')
    expect(section).toContain('006-short-height-1024x500.png')
    expect(section).not.toMatch(/no verification was recorded/)
  })

  // Its own array wins, so a manifest-derived row for the same scenario cannot make
  // the same check appear twice under two spellings.
  it('does not also render a flattened row for a scenario that has its own array', () => {
    const prompt = promptWith({
      scenarioResults: [verificationScenario({
        check_results: [{ check_id: 'own_check', status: 'pass', evidence: 'from the file' }],
      })],
      checkResults: [{ check_id: 'flattened_check', source_scenario_id: 'campaign_a:master', status: 'pass', expected: 'e' }],
    })
    const section = block(prompt)
    expect(section).toContain('own_check')
    expect(section).not.toContain('flattened_check')
  })
})
