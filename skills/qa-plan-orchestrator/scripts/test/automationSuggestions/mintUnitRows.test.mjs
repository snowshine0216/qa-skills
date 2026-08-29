import { describe, expect, it } from 'vitest'
import { mintUnitRows } from '../../lib/automationSuggestions/mintUnitRows.mjs'
import {
  pr13466Row,
  pr1655Row,
} from '../changeImpact/fixtures/traceabilityTable.mjs'

function fileDiff(path, body) {
  return [
    `diff --git a/${path} b/${path}`,
    `--- a/${path}`,
    `+++ b/${path}`,
    '@@ -1,3 +1,6 @@',
    body,
  ].join('\n')
}

function githubDiffText(entries) {
  return entries.map(({ changeId, repo, url }) => [
    `## ${changeId}`,
    '',
    `- Repository: ${repo}`,
    `- URL: ${url}`,
  ].join('\n')).join('\n\n')
}

const REACT_REPO = 'mstr-modules/react-report-editor'
const SERVER_REPO = 'mstr-kiai/server'
const NARRATIVE = githubDiffText([
  {
    changeId: 'PR-1655',
    repo: REACT_REPO,
    url: `https://github.com/${REACT_REPO}/pull/1655`,
  },
  {
    changeId: 'PR-13466',
    repo: SERVER_REPO,
    url: `https://github.com/${SERVER_REPO}/pull/13466`,
  },
])

const UPDATE_DOSSIER = fileDiff(
  'production/src/store/doc-view-slice/doc-view-slice.ts',
  [
    ' export const slice = {',
    '+function updateDossierBulk(dossierData) {',
    '+  state.executionTime = dossierData.executionTime',
    '+}',
  ].join('\n'),
)

const TYPES_ONLY = fileDiff(
  'production/src/store/types.ts',
  [
    ' export type DocViewDefinition = {',
    '+  executionTime?: number',
  ].join('\n'),
)

const SAVE_JSON = fileDiff(
  'COM/SourceCode/DSSDocumentInstance/CDSSDocumentInstanceJSON.cpp',
  [
    ' ST_STATUS CDSSDocumentInstanceJSON::Save(void) {',
    '+ST_STATUS CDSSDocumentInstanceJSON::hSaveExecutionTime() {',
    '+  return ST_OK;',
    '+}',
  ].join('\n'),
)

const FDB_ONLY = fileDiff(
  'translations/productstrings.fdb',
  '+last updated',
)

const UNIT_TEST_ALONGSIDE = [
  UPDATE_DOSSIER,
  fileDiff('production/src/store/doc-view-slice/doc-view-slice.test.ts', '+expect(updateDossierBulk).toBeDefined()'),
].join('\n')

const WDIO_ALONGSIDE = [
  UPDATE_DOSSIER,
  fileDiff('tests/wdio/footer.spec.js', '+it("shows last updated", () => {})'),
].join('\n')

const DRIVE_BY_IMPORT = fileDiff(
  'production/src/report-editor.tsx',
  [
    " import React from 'react'",
    "+import { ReportFooter } from './components/report-footer'",
  ].join('\n'),
)

function mint(rows, patches, github = NARRATIVE) {
  return mintUnitRows(rows, { patchesByChangeId: patches, githubDiffText: github })
}

describe('mintUnitRows', () => {
  it('mints one row per participating function with repo, grounded cases, and merged state', () => {
    const rows = mint(
      [pr1655Row()],
      { 'PR-1655': UPDATE_DOSSIER },
    )
    expect(rows).toEqual([
      {
        change_id: 'PR-1655',
        repo: REACT_REPO,
        path: 'production/src/store/doc-view-slice/doc-view-slice.ts',
        function: 'updateDossierBulk',
        cases: expect.stringMatching(/updateDossierBulk|dossierData|executionTime/),
        sentinel: expect.stringMatching(/executionTime|pause|omitted|absent|0/),
        state: 'merged',
      },
    ])
    expect(rows[0].cases).not.toBe('')
    expect(rows[0].cases).not.toBe('—')
  })

  it('fills repo from a github.com pull URL when Repository is blank', () => {
    const narrative = [
      '## PR-1655',
      '',
      '- Repository: —',
      `- URL: https://github.com/${REACT_REPO}/pull/1655`,
    ].join('\n')
    const [row] = mint([pr1655Row()], { 'PR-1655': UPDATE_DOSSIER }, narrative)
    expect(row.repo).toBe(REACT_REPO)
  })

  it('silences every unit row for a change_id whose patch contains a unit-test path', () => {
    expect(mint([pr1655Row()], { 'PR-1655': UNIT_TEST_ALONGSIDE })).toEqual([])
  })

  it('does not treat a WDIO spec path as a unit-test suppressor', () => {
    const rows = mint([pr1655Row()], { 'PR-1655': WDIO_ALONGSIDE })
    expect(rows.map((row) => row.function)).toEqual(['updateDossierBulk'])
  })

  it('mints nothing when changed_condition, boundary, and regression_oracle are all placeholders', () => {
    expect(mint([pr1655Row({
      changed_condition: '—',
      boundary: '—',
      regression_oracle: 'n/a',
    })], { 'PR-1655': UPDATE_DOSSIER })).toEqual([])
  })

  it('mints nothing for a catalog-only patch', () => {
    expect(mint([pr1655Row({ change_id: 'PR-16537' })], { 'PR-16537': FDB_ONLY })).toEqual([])
  })

  it('still mints iServer implementation rows (CIF OOS does not waive)', () => {
    const rows = mint([pr13466Row()], { 'PR-13466': SAVE_JSON })
    expect(rows).toEqual([
      expect.objectContaining({
        change_id: 'PR-13466',
        repo: SERVER_REPO,
        path: 'COM/SourceCode/DSSDocumentInstance/CDSSDocumentInstanceJSON.cpp',
        function: 'hSaveExecutionTime',
        state: 'merged',
      }),
    ])
  })

  it('uses function — for types-only files', () => {
    const rows = mint([pr1655Row()], { 'PR-1655': TYPES_ONLY })
    expect(rows).toEqual([
      expect.objectContaining({
        path: 'production/src/store/types.ts',
        function: '—',
      }),
    ])
  })

  it('does not mint a drive-by import that does not define a participating function', () => {
    expect(mint([pr1655Row()], { 'PR-1655': DRIVE_BY_IMPORT })).toEqual([])
  })

  it('uses sentinel — only when both boundary and changed_condition are placeholders', () => {
    const rows = mint([pr1655Row({
      changed_condition: '—',
      boundary: '—',
      regression_oracle: 'Assert `executionTime` is present on the payload.',
    })], { 'PR-1655': UPDATE_DOSSIER })
    expect(rows[0].sentinel).toBe('—')
    expect(rows[0].cases).toMatch(/executionTime/)
  })

  it('keeps open state and ignores closed-unmerged rows the caller already filtered out', () => {
    const open = mint([pr1655Row({ state: 'open' })], { 'PR-1655': UPDATE_DOSSIER })
    expect(open[0].state).toBe('open')
    expect(mint(
      [pr1655Row({ state: 'closed' })],
      { 'PR-1655': UPDATE_DOSSIER },
    )).toEqual([])
  })
})
