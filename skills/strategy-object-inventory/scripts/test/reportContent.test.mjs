import { describe, it, expect } from 'vitest'
import { gridFromReportDefinition, reportIdOf } from '../lib/reportContent.mjs'
import { gridProblems } from '../lib/gridLayout.mjs'

// GET /api/v2/reports/{id} shape (rest-api-docs, manage-page-by-information).
const v2 = {
  name: 'Unit Sales Paged', id: 'FA05',
  definition: {
    grid: {
      rows: [{ name: 'Subcategory', id: 'A1', type: 'attribute' }],
      columns: [{ name: 'Metrics', id: '0000', type: 'templateMetrics', elements: [
        { name: 'Unit Cost', id: 'M1', type: 'metric' },
        { name: 'DM_margin', id: 'M2', type: 'metric', subType: 'metric_derived' },
      ] }],
      pageBy: [{ name: 'Category', id: 'A2', type: 'attribute' }],
    },
    availableObjects: {
      attributes: [{ name: 'Subcategory', id: 'A1' }, { name: 'Category', id: 'A2' }, { name: 'Year', id: 'A3' }],
      metrics: [{ name: 'Unit Cost', id: 'M1' }, { name: 'Cost111', id: 'M3' }],
      customGroups: [{ name: 'Age Groups', id: 'C1' }],
    },
  },
}

// GET /api/model/reports/{id} shape: dataTemplate holds every report object, viewTemplate the layout.
const model = {
  information: { objectId: 'B7', name: 'RPT_X', subType: 'report_grid' },
  dataSource: { dataTemplate: { units: [
    { id: 'H1', name: 'Call Center Hierarchy', type: 'dimension' },
    { id: 'A9', name: 'Region', type: 'attribute' },
    { type: 'metrics', elements: [{ id: 'M5', name: 'Cost', subType: 'metric' }, { id: 'M6', name: 'Rev_Books', subType: 'metric_derived' }] },
  ] } },
  viewTemplate: {
    rows: { units: [{ id: 'H1', type: 'dimension' }] },
    columns: { units: [{ type: 'metrics', elements: [{ id: 'M5' }, { id: 'M6' }] }] },
    pageBy: { units: [] },
  },
}

describe('reportIdOf', () => {
  it('reads the id from either shape', () => {
    expect(reportIdOf(v2)).toBe('FA05')
    expect(reportIdOf(model)).toBe('B7')
    expect(reportIdOf({})).toBeNull()
  })
})

describe('gridFromReportDefinition', () => {
  it('maps the v2 grid and the unused available objects', () => {
    const grid = gridFromReportDefinition(v2, { recordedAt: '2026-12-01' })
    expect(grid).toEqual({
      page_by: [{ name: 'Category', kind: 'attribute' }],
      rows: [{ name: 'Subcategory', kind: 'attribute' }],
      columns: [{ name: 'Unit Cost', kind: 'metric' }, { name: 'DM_margin', kind: 'derived-metric' }],
      report_objects: [{ name: 'Year', kind: 'attribute' }, { name: 'Cost111', kind: 'metric' }, { name: 'Age Groups', kind: 'custom-group' }],
      source: 'run', recorded_at: '2026-12-01',
    })
    expect(gridProblems(grid)).toEqual([])
  })

  it('maps the modeling shape, resolving view units by id', () => {
    const grid = gridFromReportDefinition(model, { recordedAt: '2026-12-01' })
    expect(grid.rows).toEqual([{ name: 'Call Center Hierarchy', kind: 'hierarchy' }])
    expect(grid.columns).toEqual([{ name: 'Cost', kind: 'metric' }, { name: 'Rev_Books', kind: 'derived-metric' }])
    expect(grid.page_by).toEqual([])
    expect(grid.report_objects).toEqual([{ name: 'Region', kind: 'attribute' }])
    expect(gridProblems(grid)).toEqual([])
  })

  it('keeps an object prompt as its own unit and an unknown type as other', () => {
    const def = { definition: { grid: { rows: [
      { name: 'Choose metrics', type: 'prompt', subType: 'prompt_objects' },
      { name: 'Grade', type: 'consolidation' },
      { name: 'Thing', type: 'weird' },
    ], columns: [], pageBy: [] } } }
    expect(gridFromReportDefinition(def, { recordedAt: 'd' }).rows).toEqual([
      { name: 'Choose metrics', kind: 'object-prompt' },
      { name: 'Grade', kind: 'consolidation' },
      { name: 'Thing', kind: 'other' },
    ])
  })

  it('omits a zone the definition does not carry and drops nameless units', () => {
    const grid = gridFromReportDefinition({ definition: { grid: { rows: [{ type: 'attribute' }] } } }, { recordedAt: 'd' })
    expect(grid).toEqual({ rows: [], source: 'run', recorded_at: 'd' })
  })

  it('lists a report object once even when both catalogs carry it', () => {
    const def = { dataSource: { dataTemplate: { units: [{ id: 'A3', name: 'Year', type: 'attribute' }] } },
      definition: { grid: { rows: [] }, availableObjects: { attributes: [{ id: 'A3', name: 'Year' }] } } }
    expect(gridFromReportDefinition(def, { recordedAt: 'd' }).report_objects).toEqual([{ name: 'Year', kind: 'attribute' }])
  })

  it('does not mutate its input', () => {
    const copy = structuredClone(v2)
    gridFromReportDefinition(v2, { recordedAt: 'd' })
    expect(v2).toEqual(copy)
  })
})
