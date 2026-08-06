import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { renderArtifacts } from '../static/views/artifact-table.mjs'
import { renderL0 } from '../static/views/feature-board.mjs'
import { findingsSummaryCard } from '../static/views/run-record.mjs'
import { metricsCard } from '../static/views/run-summary.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const STYLES_DIR = join(HERE, '..', 'static', 'styles')

const RUN = { skill: 'qa-browser-test', feature: 'BCIN-8194', run_id: 'run-1' }

const browser = () => new JSDOM('<!doctype html><body><div id="artifacts"></div><span id="artcount"></span></body>').window

const columnsOf = (table) => [...table.querySelectorAll('col')].map((column) => column.className)

const artifactTable = () => {
  const window = browser()
  const ctx = {
    document: window.document,
    window,
    transition: () => {},
    state: {
      artifactFilter: [],
      detail: {
        run: RUN,
        artifacts: [{
          path: '/run/context/dependency_classifier_output.json',
          rel_path: 'context/dependency_classifier_output.json',
          origin: 'referenced',
          touched_by: [{ key: 'dependency_classification::1' }],
          bytes: 2_800,
          artifact_state: 'present',
          artifact_state_source: 'trace',
          applicability_reason: 'produced only on its activating branch',
        }],
        artifact_totals: { total: 1 },
        artifact_scan: { ran: true, complete: true },
      },
    },
  }
  renderArtifacts(ctx, () => {})
  return window.document.querySelector('#artifacts table')
}

const findingsTable = () => {
  const window = browser()
  const ctx = { document: window.document }
  return findingsSummaryCard(ctx, RUN, {
    total: 1,
    consolidated_count: 1,
    attributed_count: 1,
    reconciliation_status: 'reconciled',
    units: [{
      unit_id: 'campaign_83808155:master', unit_type: 'scenario', finding_types: ['selector'], count: 1,
      artifact_path: '/run/scenarios/campaign_83808155:master/findings.jsonl',
    }],
  }).querySelector('table')
}

const metricTable = () => {
  const window = browser()
  const ctx = { document: window.document }
  return metricsCard(ctx, [{ id: 'longest_stage', measurable: true, value: {
    key: 'dependency_classification::1', stage: 'dependency_classification', duration_ms: 278_362,
  } }], { metrics_total: 1, metrics_unmeasurable: 0 }).querySelector('table')
}

describe('bounded run-detail data tables', () => {
  it.each([
    ['artifacts', artifactTable, 'artifact-table', [
      'col-annotate', 'col-path', 'col-origin', 'col-touched', 'col-bytes', 'col-state', 'col-impact',
    ]],
    ['findings', findingsTable, 'findings-table', [
      'col-unit', 'col-kind', 'col-finding-type', 'col-count', 'col-artifact',
    ]],
    ['metrics', metricTable, 'metrics-table', ['col-metric', 'col-value']],
  ])('%s defines every bounded column instead of delegating width to cell content', (_name, render, tableClass, columns) => {
    const table = render()

    expect(table.classList.contains('bounded-table')).toBe(true)
    expect(table.classList.contains(tableClass)).toBe(true)
    expect(columnsOf(table)).toEqual(columns)
  })
})

// The L0 feature board — the table the BCIN-8194 row actually broke. Its
// eight declared columns (status dot, Feature, Skills, Runs, Population,
// Status, Notes, Gate) had no colgroup at all, so the Skills cell's five
// nowrap badges owned the row and pushed everything after them off-screen.
const l0Browser = () => new JSDOM('<!doctype html><body><div id="gauges"></div><section id="L0"></section></body>').window

// Shaped like the real driving feature: one key worked by five skill
// variants, five runs, one gate failure, and operator notes — every column
// the real row exercises.
const BCIN_8194_L0_ROW = {
  feature: 'BCIN-8194',
  needs_attention: true,
  run_count: 5,
  matched_runs: 5,
  population: 5,
  skills: [
    { skill: 'qa-plan-orchestrator', run_count: 2 },
    { skill: 'qa-browser-test', run_count: 1 },
    { skill: 'qa-plan-orchestrator-static-streamlined-v6', run_count: 1 },
    { skill: 'qa-browser-test-repro', run_count: 1 },
    { skill: 'qa-plan-orchestrator', run_count: 1 },
  ],
  runs: [
    { status: 'finalized', skill: 'qa-plan-orchestrator', gate_verdict: 'pass' },
    { status: 'finalized', skill: 'qa-plan-orchestrator', gate_verdict: 'fail' },
    { status: 'finalized', skill: 'qa-browser-test', gate_verdict: 'pass' },
    { status: 'in_progress', skill: 'qa-plan-orchestrator-static-streamlined-v6', gate_verdict: null },
    { status: 'abandoned', skill: 'qa-browser-test-repro', gate_verdict: null },
  ],
  annotations: { total: 2, max_severity: 'error' },
}

function l0Ctx(features) {
  const window = l0Browser()
  return {
    document: window.document,
    window,
    transition: () => {},
    state: {
      l0: {
        totals: { feature_keys: features.length, features: features.length, runs: 5, population: 5, excluded_by_verdict: {}, needs_attention: 1 },
        features,
      },
      filters: { feature: '', skills: [], statuses: [] },
    },
  }
}

const l0Table = () => {
  const ctx = l0Ctx([BCIN_8194_L0_ROW])
  renderL0(ctx, () => {}, () => {})
  return ctx.document.querySelector('#L0 table')
}

describe('the L0 feature board declares every column through a colgroup', () => {
  it('is a bounded table with one track per header, not a table sized by its content', () => {
    const table = l0Table()
    expect(table.classList.contains('bounded-table')).toBe(true)
    expect(table.classList.contains('l0-table')).toBe(true)

    const headers = [...table.querySelectorAll('thead th')]
    const columns = [...table.querySelectorAll('col')]
    expect(headers).toHaveLength(8)
    expect(columns).toHaveLength(8)
    expect(columns.map((column) => column.className)).toEqual([
      'col-dot', 'col-feature', 'col-skills', 'col-runs', 'col-population', 'col-status', 'col-notes', 'col-gate',
    ])
  })

  it('stays inside the same .tbl-wrap boundary the run-detail tables use', () => {
    expect(l0Table().closest('.tbl-wrap')).not.toBeNull()
  })

  it('groups every skill badge in a wrap-capable container instead of one unbroken inline run', () => {
    const group = l0Table().querySelector('tbody tr .skill-badges')
    expect(group).not.toBeNull()
    expect(group.querySelectorAll('.skill-badge')).toHaveLength(5)
  })
})

describe('the L0 and skill-badge styles permit natural wrapping (source contract)', () => {
  const shellCss = readFileSync(join(STYLES_DIR, 'shell.css'), 'utf8')
  const tablesCss = readFileSync(join(STYLES_DIR, 'tables.css'), 'utf8')

  it('no longer pins skill badges to one unbreakable line', () => {
    const rule = shellCss.match(/\.skill-badge\{[^}]*\}/)?.[0] ?? ''
    expect(rule).not.toMatch(/white-space:\s*nowrap/)
  })

  it('lets the badge group wrap onto more than one line', () => {
    expect(shellCss).toMatch(/\.skill-badges\{[^}]*flex-wrap:\s*wrap[^}]*\}/)
  })

  it('declares a bounded width track for every L0 column', () => {
    for (const track of ['col-dot', 'col-feature', 'col-skills', 'col-runs', 'col-population', 'col-status', 'col-notes', 'col-gate']) {
      expect(tablesCss, `table.l0-table .${track} must declare a width`).toMatch(new RegExp(`table\\.l0-table \\.${track}\\{width:`))
    }
  })
})
