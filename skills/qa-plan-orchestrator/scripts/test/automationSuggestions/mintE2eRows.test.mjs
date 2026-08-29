import { describe, expect, it } from 'vitest'
import { mintE2eRows } from '../../lib/automationSuggestions/mintE2eRows.mjs'
import {
  LIBRARY_REPORT_MATRIX,
  pr13466Row,
  pr1655Row,
} from '../changeImpact/fixtures/traceabilityTable.mjs'

const SPINE = {
  platform_matrix: LIBRARY_REPORT_MATRIX,
  dimensions: [{
    id: 'incremental-edit',
    values: [
      'change a report filter after first open',
      { value: 'change a selector after first open' },
    ],
  }],
}

const FILTER_CONDITION =
  'footer renders executionTime; change a report filter after first open; change a selector after first open; pause mode still returns before that branch'

function mint(rows, extra = {}) {
  return mintE2eRows(rows, { spine: SPINE, ...extra })
}

function libraryRows(rows) {
  return rows.filter((row) => row.skip === '—')
}

function skipRows(rows) {
  return rows.filter((row) => row.skip !== '—')
}

describe('mintE2eRows', () => {
  it('mints Library rows for implicated spine transitions and skip for GitHub-named iServer', () => {
    const rows = mint([
      pr1655Row({ changed_condition: FILTER_CONDITION }),
      pr13466Row(),
    ])
    expect(libraryRows(rows).some((row) => (
      row.surface === 'Library-Report'
      && row.mode === 'consumption'
      && row.transition === 'change a report filter after first open'
      && row.skip === '—'
    ))).toBe(true)
    expect(libraryRows(rows).some((row) => (
      row.transition === 'change a selector after first open' && row.mode === 'consumption'
    ))).toBe(true)
    expect(skipRows(rows)).toEqual([
      expect.objectContaining({
        change_id: 'PR-13466',
        surface: 'iServer',
        mode: '—',
        transition: '—',
        oracle: '—',
        sentinel: '—',
        fixture_role: '—',
        skip: expect.stringMatching(/iServer is not Library/),
        state: 'merged',
      }),
    ])
    expect(skipRows(rows)[0].skip).not.toMatch(/^out of scope$/i)
  })

  it('does not mint a Library row from surfaces-only when changed_condition is also a placeholder', () => {
    const rows = mint([pr1655Row({
      changed_condition: '—',
      state_transition: '—',
      boundary: '—',
      regression_oracle: '—',
    })])
    expect(libraryRows(rows)).toEqual([])
  })

  it('phrases transition from changed_condition when state_transition and spine do not name one', () => {
    const rows = mint([pr1655Row()], { spine: { platform_matrix: LIBRARY_REPORT_MATRIX, dimensions: [] } })
    expect(libraryRows(rows).length).toBeGreaterThan(0)
    expect(libraryRows(rows).every((row) => /executionTime|pause|footer|truthy/.test(row.transition))).toBe(true)
    expect(libraryRows(rows).some((row) => row.mode === 'authoring')).toBe(true)
    expect(libraryRows(rows).some((row) => row.mode === 'consumption')).toBe(true)
  })

  it('does not OR-combine filter and selector into one transition', () => {
    const rows = mint([pr1655Row({ changed_condition: FILTER_CONDITION })])
    expect(libraryRows(rows).some((row) => /filter or selector/i.test(row.transition))).toBe(false)
    const transitions = [...new Set(libraryRows(rows).map((row) => row.transition))]
    expect(transitions.some((text) => /filter/.test(text))).toBe(true)
    expect(transitions.some((text) => /selector/.test(text))).toBe(true)
  })

  it('assigns pause to authoring and incremental filter/selector to consumption without a mode×transition cross-product', () => {
    const rows = libraryRows(mint([pr1655Row({ changed_condition: FILTER_CONDITION })]))
    expect(rows.some((row) => /pause/i.test(row.transition) && row.mode === 'authoring')).toBe(true)
    expect(rows.some((row) => /pause/i.test(row.transition) && row.mode === 'consumption')).toBe(false)
    expect(rows.filter((row) => /filter/.test(row.transition)).every((row) => row.mode === 'consumption')).toBe(true)
    expect(rows.filter((row) => /selector/.test(row.transition)).every((row) => row.mode === 'consumption')).toBe(true)
    expect(rows.every((row) => row.mode !== 'authoring or consumption')).toBe(true)
  })

  it('drops a Library row when justified CIF OOS names that Library coordinate, without turning it into a skip', () => {
    const rows = mint([pr1655Row({ changed_condition: FILTER_CONDITION })], {
      cifFindings: [{
        change_id: 'PR-1655',
        kind: 'named-coordinate-drop',
        subject: 'Library-Report/authoring',
        status: 'oos',
        reason: 'unsupported-execution-unit',
      }],
    })
    expect(libraryRows(rows).some((row) => row.mode === 'authoring')).toBe(false)
    expect(libraryRows(rows).some((row) => row.mode === 'consumption')).toBe(true)
    expect(skipRows(rows).some((row) => row.surface === 'Library-Report')).toBe(false)
  })

  it('does not let a global consumption lock suppress authoring', () => {
    const rows = mint([pr1655Row({ changed_condition: FILTER_CONDITION })], {
      cifFindings: [{
        change_id: 'PR-1655',
        kind: 'named-coordinate-drop',
        subject: 'consumption lock',
        status: 'oos',
        reason: 'consumption-only lock',
      }],
    })
    expect(libraryRows(rows).some((row) => row.mode === 'authoring')).toBe(true)
  })

  it('merges identical Library identity across change_ids and keeps skip grain per change', () => {
    const shared = {
      changed_condition: FILTER_CONDITION,
      boundary: pr1655Row().boundary,
      regression_oracle: pr1655Row().regression_oracle,
    }
    const rows = mint([
      pr1655Row(shared),
      pr13466Row({
        surfaces: 'Library (JSON consumer)',
        ...shared,
      }),
    ])
    const filter = libraryRows(rows).find((row) => /filter/.test(row.transition) && row.mode === 'consumption')
    expect(filter.change_id).toBe('PR-13466; PR-1655')
    expect(filter.fixture_role).toBe('filter-grid')
    expect(filter.oracle).toMatch(/executionTime/)
    expect(skipRows(rows)).toEqual([])
  })

  it('does not merge Library rows with disagreeing named fixture roles', () => {
    const left = pr1655Row({
      change_id: 'PR-1',
      changed_condition: 'change a report filter after first open',
      state_transition: '—',
    })
    const right = {
      ...pr1655Row({
        change_id: 'PR-2',
        changed_condition: 'change a report filter after first open',
        state_transition: '—',
      }),
      regression_oracle: pr1655Row().regression_oracle,
    }
    const rows = mint([left, right])
    const filters = libraryRows(rows).filter((row) => /filter/.test(row.transition))
    expect(filters.every((row) => row.fixture_role === 'filter-grid')).toBe(true)
  })

  it('uses oracle — when regression_oracle is a placeholder, and names BIWeb as a skip', () => {
    const rows = mint([pr1655Row({
      surfaces: 'BIWeb dossier',
      changed_condition: FILTER_CONDITION,
      regression_oracle: '—',
      state_transition: '—',
    })])
    expect(libraryRows(rows)).toEqual([])
    expect(skipRows(rows)).toEqual([
      expect.objectContaining({
        surface: 'BIWeb dossier',
        skip: expect.stringMatching(/BIWeb/),
        oracle: '—',
      }),
    ])
  })

  it('sets fixture_role to selector-grid and normal-grid from the transition heuristic', () => {
    const rows = libraryRows(mint([pr1655Row({ changed_condition: FILTER_CONDITION })]))
    expect(rows.find((row) => /selector/.test(row.transition)).fixture_role).toBe('selector-grid')
    expect(rows.find((row) => /pause/i.test(row.transition)).fixture_role).toBe('normal-grid')
  })

  it('does not mint closed-unmerged rows', () => {
    expect(mint([pr1655Row({ state: 'closed', changed_condition: FILTER_CONDITION })])).toEqual([])
  })
})
