// S5.1 (qbt-final-report-excluded-block/v1): a 44cca384-shaped run — 162 frozen browser
// units, 35 selected by an ids selector, 127 excluded — used to render EVERY unit twice
// in the final_report prompt (raw input + verification evidence), ~190 KB of which was
// 127 `not executed ({"code":"EXECUTION_SCOPE_EXCLUDED", …<1.4 KB id list>})` blocks.
// Excluded units now collapse into one `## Excluded by scope` block, one bullet per
// source-scenario family, while the tally (Total / Out of scope) is untouched.
import { describe, it, expect } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { buildExecutionScope, projectScenariosToScope } from '../../lib/scenario-execution/executionScope.mjs'
import { resolvePlannedScenarios } from '../../lib/run-reporting/plannedScenarios.mjs'
import { synthesizeMissingResults, countScenarioStatuses } from '../../lib/run-reporting/finalReportScenarios.mjs'
import { buildReportFamilies, familyKeyCompare } from '../../lib/run-reporting/reportFamilies.mjs'
import { buildFinalReportPrompt } from '../../lib/run-reporting/finalReportBuilder.mjs'
import { partitionScopeRows, renderExcludedByScope } from '../../lib/run-reporting/finalReportScopeRows.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const RAW_HEADING = '## Admission-filtered per-scenario raw input'
const VERIFICATION_HEADING = '## Verification evidence per scenario'
const EXCLUDED_HEADING = '## Excluded by scope'
const MATRIX_HEADING = '## Pass / Fail / Blocked Matrix'
const MATRIX_INSTRUCTION = '(one row per SELECTED unit: unit id | scenario title | status | steps; excluded units appear only in the "Excluded by scope" block — copy that block verbatim)'

const SELECTED_SCENARIO_RANGE = { from: 34, to: 53 }
const isSelectedScenario = (sourceId) => {
  const n = Number(String(sourceId).match(/^scenario-(\d+)$/)?.[1])
  return n >= SELECTED_SCENARIO_RANGE.from && n <= SELECTED_SCENARIO_RANGE.to
}

const passResult = (id) => ({ scenario_id: id, status: 'pass', steps_pass: 1, steps_total: 1, observations: [] })

const promptFor = (over = {}) => buildFinalReportPrompt({
  runId: 'BCIN-S5', runDir: '/tmp/s5', summary: { total: 0, pass: 0, fail: 0, blocked: 0 },
  scenarioResults: [], outputFile: '/tmp/s5/final_report.md', strategyTestRunDir: '/tmp/st',
  ...over,
})

const sectionBetween = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to))
const excludedBlockOf = (prompt) => sectionBetween(prompt, EXCLUDED_HEADING, MATRIX_HEADING)
const bulletsOf = (block) => block.split('\n')
  .map((line) => line.match(/^- (scenario-\d+) — .+: (\d+) units excluded$/))
  .filter(Boolean)
  .map((m) => ({ family: m[1], count: Number(m[2]) }))

// The 44cca384 partition, frozen from the shared bcin9446 fixture exactly as
// exclusiveCloneFreeze.test.mjs does — the manifest builder is NOT edited here.
function freezeFixtureRun() {
  const scenarios = readFixture('scenarios.json')
  const aggregate = readFixture('objects_aggregate.json')
  const manifest = buildManifest({ parsedPlan: { scenarios }, objectsToCreate: aggregate })
  const selectedIds = manifest.execution_units.filter((u) => isSelectedScenario(u.source_scenario_id)).map((u) => u.id)
  const scope = buildExecutionScope({
    expression: selectedIds.join(','),
    candidates: manifest.execution_units.map((u) => ({ id: u.id, priority: 'P1' })),
  })
  const plannedScenarios = resolvePlannedScenarios({
    manifest,
    taskScenarios: projectScenariosToScope(manifest.execution_units.map((u) => ({ id: u.id, title: null, status: 'pending' })), scope),
  })
  const results = selectedIds.map(passResult)
  const all = [...results, ...synthesizeMissingResults({ plannedScenarios, resultIds: new Set(selectedIds) })]
  const families = buildReportFamilies({ coverageManifest: manifest, plannedScenarios })
  return { manifest, selectedIds, scope, plannedScenarios, all, families }
}

function writeEvidenceSlice(prompt) {
  const dir = process.env.QBT_S5_EVIDENCE_DIR
  if (!dir) return null
  const slice = prompt.slice(prompt.indexOf(EXCLUDED_HEADING), prompt.indexOf('## Rules'))
  const target = resolve(process.cwd(), dir)
  mkdirSync(target, { recursive: true })
  writeFileSync(join(target, 'final_report_scenarios.md'), slice)
  return slice
}

describe('buildFinalReportPrompt — Excluded by scope (44cca384-shaped fixture)', () => {
  it('collapses the 127 excluded units of the 44cca384-shaped fixture into one Excluded by scope block in both per-unit sections while rendering the 35 selected units with titles and leaving the tally untouched', () => {
    const { manifest, selectedIds, scope, all, families } = freezeFixtureRun()
    expect(selectedIds).toHaveLength(35)
    expect(all).toHaveLength(162)
    expect(countScenarioStatuses(all).out_of_scope).toBe(127)

    const prompt = promptFor({
      summary: { total: all.length, ...countScenarioStatuses(all) },
      scenarioResults: all, executionScope: scope, families,
    })
    const rawSection = sectionBetween(prompt, RAW_HEADING, VERIFICATION_HEADING)
    const verificationSection = sectionBetween(prompt, VERIFICATION_HEADING, '## Rules')

    expect(rawSection.match(/^### scenario-\d+--/gm)).toHaveLength(35)
    expect(verificationSection.match(/^### scenario-\d+--/gm)).toHaveLength(35)
    expect(prompt.match(/^## Excluded by scope$/gm)).toHaveLength(1)
    expect(prompt).not.toContain('EXECUTION_SCOPE_EXCLUDED')
    expect(prompt).not.toMatch(/excluded by the frozen execution scope; no result\.json was expected/)

    const block = excludedBlockOf(prompt)
    const bullets = bulletsOf(block)
    const excludedFamilies = [...new Set(
      manifest.execution_units.filter((u) => !isSelectedScenario(u.source_scenario_id)).map((u) => u.source_scenario_id),
    )].sort(familyKeyCompare)
    expect(bullets).toHaveLength(86)
    expect(bullets.reduce((sum, b) => sum + b.count, 0)).toBe(127)
    expect(bullets.map((b) => b.family)).toEqual(excludedFamilies)
    expect(block).toContain('127 units in 86 scenario families were excluded by the frozen execution scope (selector: 35 explicit unit ids; authoritative list in `execution_scope.json`). They are counted as out_of_scope in the Summary and are not failures.')

    expect(prompt).toContain('### scenario-36--Library-Report--authoring — Save keeps the named editor manipulation on the same in-library report — PASS (1/1 steps)')
    expect(prompt).toContain('selector: 35 explicit unit ids')
    // The frozen expression is the 1.4 KB comma-joined id list; the block never carries it.
    // (The Execution Scope sub-section still renders it once — that is why the check is on
    // the block, not the whole prompt; the manifest-order join below differs from the
    // canonical sorted expression, so the packet's prompt-wide check passes as well.)
    expect(scope.expression).toHaveLength(1394)
    expect(block).not.toContain(scope.expression)
    expect(prompt).not.toContain(selectedIds.join(','))
    expect(prompt).toContain('- Out of scope: 127')
    expect(prompt).toContain('Total: 162')
    expect(prompt).toContain(MATRIX_INSTRUCTION)

    const blockAt = prompt.indexOf(EXCLUDED_HEADING)
    expect(blockAt).toBeGreaterThan(prompt.indexOf('Cite `execution_scope.json` as the authoritative frozen scope.'))
    expect(blockAt).toBeLessThan(prompt.indexOf(MATRIX_HEADING))

    const slice = writeEvidenceSlice(prompt)
    if (slice !== null) expect(slice.split('\n').length).toBeLessThan(400)
  })

  it('renders no Excluded by scope block and today\'s heading shape when nothing is excluded and no title is known', () => {
    const results = [
      { scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3, observations: ['o1'] },
      { scenario_id: 'scenario-02', status: 'fail', steps_total: 4, steps_pass: 2, observations: [] },
    ]
    const prompt = promptFor({ summary: { total: 2, pass: 1, fail: 1, blocked: 0 }, scenarioResults: results })

    expect(prompt).not.toContain(EXCLUDED_HEADING)
    expect(prompt).toContain('### scenario-01 — PASS (3/3 steps)\n  - Observations:\n    - o1')
    expect(prompt).toContain('### scenario-02 — FAIL (2/4 steps)')
    expect(prompt).toContain(`\n${MATRIX_HEADING}\n${MATRIX_INSTRUCTION}\n`)
  })

  it('groups a result whose unit id is unknown to the manifest under its scenarioIdOfUnitId fallback with an (untitled) label', () => {
    const results = [
      { scenario_id: 'scenario-07--Library-Report--authoring', status: 'pass', steps_total: 1, steps_pass: 1, observations: [] },
      { scenario_id: 'scenario-09--Library-Report--authoring', status: 'out_of_scope', result_absent: true, steps_total: 0, steps_pass: 0, status_reason: { code: 'EXECUTION_SCOPE_EXCLUDED' }, observations: [] },
      { scenario_id: 'scenario-09--Library-Report--consumption', status: 'out_of_scope', result_absent: true, steps_total: 0, steps_pass: 0, status_reason: { code: 'EXECUTION_SCOPE_EXCLUDED' }, observations: [] },
    ]
    const prompt = promptFor({
      summary: { total: 3, pass: 1, fail: 0, blocked: 0, out_of_scope: 2 }, scenarioResults: results, families: null,
      executionScope: { expression: 'scenario-07--Library-Report--authoring', selector: { kind: 'ids', value: ['scenario-07--Library-Report--authoring'] }, selected_ids: ['scenario-07--Library-Report--authoring'], excluded_ids: results.slice(1).map((r) => r.scenario_id) },
    })

    expect(prompt).toContain('### scenario-07--Library-Report--authoring — PASS (1/1 steps)')
    expect(excludedBlockOf(prompt)).toContain('- scenario-09 — (untitled): 2 units excluded')
    expect(excludedBlockOf(prompt)).toContain('2 units in 1 scenario families were excluded by the frozen execution scope (selector: 1 explicit unit ids;')
    expect(prompt).not.toContain('EXECUTION_SCOPE_EXCLUDED')
    expect(prompt.match(/^### scenario-09--/gm)).toBeNull()
  })

  it('labels an ids selector by its selected count and a priority selector by its priorities, never by the frozen expression', () => {
    const excluded_by_family = [{ family_key: 'scenario-03', title: 'Filters', unit_ids: ['scenario-03--A--b'], count: 1 }]
    const ids = renderExcludedByScope({
      excluded_by_family,
      executionScope: { expression: 'scenario-01--A--b,scenario-02--A--b', selector: { kind: 'ids', value: ['scenario-01--A--b', 'scenario-02--A--b'] }, selected_ids: ['scenario-01--A--b', 'scenario-02--A--b'] },
    })
    const priority = renderExcludedByScope({
      excluded_by_family,
      executionScope: { expression: 'priority:P0', selector: { kind: 'priority', value: 'P0' }, selected_ids: ['scenario-01--A--b'] },
    })
    const all = renderExcludedByScope({ excluded_by_family, executionScope: { expression: null, selector: { kind: 'all', value: null } } })
    const noSelector = renderExcludedByScope({ excluded_by_family, executionScope: { expression: 'priority:P0' } })

    expect(ids).toContain('(selector: 2 explicit unit ids;')
    expect(ids).not.toContain('scenario-01--A--b,scenario-02--A--b')
    expect(priority).toContain('(selector: priority P0;')
    expect(priority).not.toContain('priority:P0')
    expect(all).toContain('(selector: all;')
    expect(noSelector).toContain('(selector: all;')
    expect(ids).toBe('## Excluded by scope\n\n1 units in 1 scenario families were excluded by the frozen execution scope (selector: 2 explicit unit ids; authoritative list in `execution_scope.json`). They are counted as out_of_scope in the Summary and are not failures.\n\n- scenario-03 — Filters: 1 units excluded\n')
    expect(renderExcludedByScope({ excluded_by_family: [], executionScope: null })).toBe('')
  })
})

describe('partitionScopeRows (pure)', () => {
  const families = {
    unit_families: { 'u-1': 'scenario-10', 'u-2': 'scenario-2', 'u-3': 'scenario-2' },
    family_titles: { 'scenario-10': 'Ten', 'scenario-2': 'Two' },
    unit_titles: { 'u-1': 'Ten', 'u-2': 'Two', 'u-3': 'Two' },
  }
  const results = [
    { scenario_id: 'u-1', status: 'out_of_scope' },
    { scenario_id: 'u-3', status: 'out_of_scope' },
    { scenario_id: 'u-2', status: 'out_of_scope' },
    { scenario_id: 'r-1', status: 'pass' },
    { scenario_id: 'r-2', status: 'blocked' },
    { scenario_id: 'zeta--x', status: 'out_of_scope' },
  ]

  it('keeps rendered results in input order and groups excluded ones by family, sorted', () => {
    const { rendered, excluded_by_family } = partitionScopeRows({ scenarioResults: results, families })

    expect(rendered).toEqual([{ scenario_id: 'r-1', status: 'pass' }, { scenario_id: 'r-2', status: 'blocked' }])
    expect(excluded_by_family).toEqual([
      { family_key: 'scenario-2', title: 'Two', unit_ids: ['u-2', 'u-3'], count: 2 },
      { family_key: 'scenario-10', title: 'Ten', unit_ids: ['u-1'], count: 1 },
      { family_key: 'zeta', title: null, unit_ids: ['zeta--x'], count: 1 },
    ])
  })

  it('is pure — the input arrays are not mutated and identical input yields equal output', () => {
    const snapshot = structuredClone(results)
    const first = partitionScopeRows({ scenarioResults: results, families })
    const second = partitionScopeRows({ scenarioResults: results, families })

    expect(results).toEqual(snapshot)
    expect(first).toEqual(second)
    expect(partitionScopeRows({ scenarioResults: [], families: null })).toEqual({ rendered: [], excluded_by_family: [] })
  })
})
