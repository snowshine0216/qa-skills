import { describe, it, expect } from 'vitest'
import {
  deriveKnowledgeSaveSkipped,
  buildFinalReportPromptInput,
} from '../../lib/run-reporting/finalReportPromptInput.mjs'
import { buildFinalReportPrompt } from '../../lib/run-reporting/finalReportBuilder.mjs'

const TALLY = {
  scenarioResults: [{ scenario_id: 'scenario-01', status: 'pass' }],
  allScenarioResults: [
    { scenario_id: 'scenario-01', status: 'pass' },
    { scenario_id: 'scenario-02', status: 'blocked' },
  ],
  counts: { pass: 1, fail: 0, blocked: 1 },
  captureFailureCount: 2,
}

const SNAPSHOTS = {
  progressSnapshotPath: '/run/derived/test_progress.aaa.md',
  objectsSnapshotPath: null,
  reviewSnapshotPath: '/run/derived/review_result.bbb.md',
}

const COVERAGE = { coverageStatus: { status: 'pass' }, checkResults: [{ check_id: 'c1' }], gateWaivers: [{ gate: 'g1' }] }

function makeTask(overrides = {}) {
  return {
    run_id: 'FR-1',
    scenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }],
    stages: { knowledge_save: { status: 'completed' }, final_report: { status: 'pending' } },
    ...overrides,
  }
}

function build(overrides = {}) {
  return buildFinalReportPromptInput({
    task: makeTask(),
    runDir: '/run',
    reportPath: '/run/final_report.md',
    tally: TALLY,
    snapshots: SNAPSHOTS,
    coverage: COVERAGE,
    findingsSection: '## Findings\n',
    strategyTestRunDir: '/runs/strategy/test-1',
    costReportAvailable: true,
    ...overrides,
  })
}

describe('deriveKnowledgeSaveSkipped (pure)', () => {
  it('is null when knowledge_save completed', () => {
    expect(deriveKnowledgeSaveSkipped(makeTask())).toBeNull()
  })

  it('is null when knowledge_save is still pending', () => {
    expect(deriveKnowledgeSaveSkipped(makeTask({ stages: { knowledge_save: { status: 'pending' } } }))).toBeNull()
  })

  it('is null when the run has no knowledge_save stage at all', () => {
    expect(deriveKnowledgeSaveSkipped(makeTask({ stages: {} }))).toBeNull()
  })

  it('surfaces the recorded skip reason when knowledge_save was skipped', () => {
    const task = makeTask({ stages: { knowledge_save: { status: 'skipped', skipped_reason: 'no findings captured' } } })
    expect(deriveKnowledgeSaveSkipped(task)).toBe('no findings captured')
  })

  it('falls back to a generic reason when the skip recorded none', () => {
    const task = makeTask({ stages: { knowledge_save: { status: 'skipped' } } })
    expect(deriveKnowledgeSaveSkipped(task)).toBe('knowledge_save was skipped')
  })
})

describe('buildFinalReportPromptInput (pure)', () => {
  it('totals every PLANNED scenario, not just those with a result (D3)', () => {
    expect(build().summary).toEqual({ total: 2, pass: 1, fail: 0, blocked: 1 })
  })

  it('passes the full result set — synthesized blocked entries included — to the prompt', () => {
    expect(build().scenarioResults).toBe(TALLY.allScenarioResults)
  })

  // S5.1: the collapse of excluded units happens in RENDERING (finalReportScopeRows), never
  // by filtering the tally — the identity above is what guarantees the Summary counts stay.
  it('passes the tally\'s families through, and null for a legacy tally without the key', () => {
    const families = { unit_families: { 'scenario-01': 'scenario-01' }, family_titles: {}, unit_titles: {} }
    expect(build({ tally: { ...TALLY, families } }).families).toBe(families)
    expect(build().families).toBeNull()
    expect(build().scenarioResults).toBe(TALLY.allScenarioResults)
  })

  // S5.2: the stage hands over collectReportEnrichment's table load result; the prompt
  // input projects its markdown (or null when absent/empty) so buildFinalReportPrompt
  // embeds a string and a legacy caller without the field is unchanged.
  it('projects the Test objects table markdown, and null when the enrichment carries none', () => {
    const markdown = '## Test objects\n\n| Scenario | Alias | Role | Title | Object id | Folder | Open |\n|---|---|---|---|---|---|---|\n| u-1 | A | base (created) | A | X | /F | — |\n'
    expect(build({ testObjectsTable: { rows: [{ unit_id: 'u-1' }], unresolved_aliases: [], inventory_lookup: 'ok', markdown } }).testObjectsTable).toBe(markdown)
    expect(build({ testObjectsTable: { rows: [], unresolved_aliases: [], inventory_lookup: 'skipped', markdown: '' } }).testObjectsTable).toBeNull()
    expect(build({ testObjectsTable: markdown }).testObjectsTable).toBe(markdown)
    expect(build({ testObjectsTable: null }).testObjectsTable).toBeNull()
    expect(build().testObjectsTable).toBeNull()
    expect(buildFinalReportPrompt(build({ testObjectsTable: { markdown }, coverage: { coverageStatus: null, checkResults: [], gateWaivers: [] } }))).toContain(markdown)
  })

  it('projects the committed capture-failure count without changing the status summary', () => {
    const input = build()

    expect(input.capture_failure_count).toBe(2)
    expect(input.summary).toEqual({ total: 2, pass: 1, fail: 0, blocked: 1 })
  })

  it('renders the assembled capture-failure count into the final prompt as instrumentation only', () => {
    const prompt = buildFinalReportPrompt(build({
      coverage: { coverageStatus: null, checkResults: [], gateWaivers: [] },
    }))

    expect(prompt).toContain('Capture failures (instrumentation only): 2')
    expect(prompt).toMatch(/capture failures.*never change scenario status/i)
  })

  it('defaults capture_failure_count to zero for a legacy tally', () => {
    const { captureFailureCount: _omitted, ...legacyTally } = TALLY

    expect(build({ tally: legacyTally }).capture_failure_count).toBe(0)
  })

  it('carries the run id, run dir and output file through', () => {
    const input = build()
    expect(input.runId).toBe('FR-1')
    expect(input.runDir).toBe('/run')
    expect(input.outputFile).toBe('/run/final_report.md')
  })

  it('spreads the three snapshot paths, preserving a null for an unavailable one', () => {
    const input = build()
    expect(input.progressSnapshotPath).toBe('/run/derived/test_progress.aaa.md')
    expect(input.objectsSnapshotPath).toBeNull()
    expect(input.reviewSnapshotPath).toBe('/run/derived/review_result.bbb.md')
  })

  it('carries the coverage status, check results and gate waivers through', () => {
    const input = build()
    expect(input.coverageStatus).toEqual({ status: 'pass' })
    expect(input.checkResults).toEqual([{ check_id: 'c1' }])
    expect(input.gateWaivers).toEqual([{ gate: 'g1' }])
  })

  it('leaves coverage fields at their v1 values for a run with no manifest', () => {
    const input = build({ coverage: { coverageStatus: null, checkResults: [], gateWaivers: [] } })
    expect(input.coverageStatus).toBeNull()
    expect(input.checkResults).toEqual([])
    expect(input.gateWaivers).toEqual([])
  })

  it('carries strategyTestRunDir, costReportAvailable and findingsSection through', () => {
    const input = build({ costReportAvailable: false })
    expect(input.strategyTestRunDir).toBe('/runs/strategy/test-1')
    expect(input.costReportAvailable).toBe(false)
    expect(input.findingsSection).toBe('## Findings\n')
  })

  it('surfaces a skipped knowledge_save on the prompt input', () => {
    const task = makeTask({ stages: { knowledge_save: { status: 'skipped', skipped_reason: 'nothing durable' } } })
    expect(build({ task }).knowledgeSaveSkipped).toBe('nothing durable')
  })

  it('projects the knowledge-save promotion summary from the completed task stage', () => {
    const promotionSummary = {
      promoted_count: 3,
      skipped_count: 2,
      skipped_by_reason: { not_non_obvious: ['f-4', 'f-5'] },
      force_promoted: [{ finding_id: 'f-1', class: 'iserver-overlay' }],
    }
    const task = makeTask({
      stages: { knowledge_save: { status: 'completed', promotion_summary: promotionSummary } },
    })

    expect(build({ task }).promotionSummary).toBe(promotionSummary)
  })

  it('uses null when knowledge_save has no promotion summary', () => {
    expect(build().promotionSummary).toBeNull()
  })

  it('carries the frozen execution scope into the report prompt input', () => {
    const executionScope = { expression: 'priority:P0', selected_ids: ['p0'], excluded_ids: ['p1'] }
    expect(build({ executionScope }).executionScope).toBe(executionScope)
  })

  it('is pure — it does not mutate the tally it was handed', () => {
    const tally = JSON.parse(JSON.stringify(TALLY))
    const snapshot = JSON.parse(JSON.stringify(tally))
    build({ tally })
    expect(tally).toEqual(snapshot)
  })
})

it.each(['mismatch', 'unobserved'])('reports current unit and summary credit for %s historical PASS evidence', (compatibility) => {
  const coverage = { ...COVERAGE, checkResults: [{ unit_id: 'scenario-01', check_id: 'c1', status: 'pass', credit_status: 'pending', status_kind: 'required', description: 'Open Sort; Sort appears.', presentation_compatibility: compatibility }] }
  const result = build({ coverage })
  expect(result.scenarioResults[0]).toMatchObject({ status: 'pending', historical_status: 'pass' })
  expect(result.summary).toMatchObject({ total: 2, pass: 0, blocked: 1, pending: 1 })
  expect(TALLY.allScenarioResults[0].status).toBe('pass')
})
