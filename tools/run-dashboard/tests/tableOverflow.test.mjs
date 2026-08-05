import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { renderArtifacts } from '../static/views/artifact-table.mjs'
import { findingsSummaryCard } from '../static/views/run-record.mjs'
import { metricsCard } from '../static/views/run-summary.mjs'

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
