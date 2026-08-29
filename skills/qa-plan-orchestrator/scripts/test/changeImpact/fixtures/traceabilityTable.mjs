import { TRACEABILITY_COLUMNS } from '../../../lib/context/traceabilityRowContract.mjs'

export function tableRow(values) {
  return `| ${TRACEABILITY_COLUMNS.map((name) => values[name] ?? '—').join(' | ')} |`
}

export function traceabilityTable(rows) {
  return [
    '## GitHub Traceability',
    '',
    `| ${TRACEABILITY_COLUMNS.join(' | ')} |`,
    `| ${TRACEABILITY_COLUMNS.map(() => '---').join(' | ')} |`,
    ...rows.map(tableRow),
    '',
  ].join('\n')
}

export const PR_1655_STATE_TRANSITION =
  '`updateDossierBulk` copies `dossierData.executionTime` into the store; omitted field dispatches `undefined` and drops the stamp'

export const PR_1655_CHANGED_CONDITION =
  'footer renders `rowsColsStatusWithTime` only when `executionTime` is truthy; pause mode still returns before that branch'

export const PR_1655_BOUNDARY =
  'executionTime present vs absent/0; pause vs running; locale `L LTS` vs first-commit hardcoded US format'

export const PR_1655_ORACLE =
  'Assert a freshly executed grid report footer shows a locale-formatted last-updated time beside row/column counts, and that a missing `executionTime` keeps the rows/cols-only string.'

export const PR_1655_SURFACES = 'Library report editor and consumption footer'

export const PR_13466_SURFACES = 'Library (JSON consumer), iServer'

export const PR_13466_ORACLE =
  'Assert a freshly executed Library report instance JSON includes `executionTime` on both full and partial document JSON.'

export const LIBRARY_REPORT_MATRIX = Object.freeze([
  { token: 'Library-Report', modes: ['authoring', 'consumption'] },
])

export function pr1655Row(overrides = {}) {
  return {
    change_id: 'PR-1655',
    source: 'pull_request',
    state: 'merged',
    component: 'Library report footer + doc-view `executionTime` store',
    changed_condition: PR_1655_CHANGED_CONDITION,
    shared_consumers: '`report-editor.tsx` (imports `ReportFooter`); same-package doc-view slice consumers',
    state_transition: PR_1655_STATE_TRANSITION,
    boundary: PR_1655_BOUNDARY,
    surfaces: PR_1655_SURFACES,
    regression_oracle: PR_1655_ORACLE,
    ...overrides,
  }
}

export function pr13466Row(overrides = {}) {
  return {
    change_id: 'PR-13466',
    source: 'pull_request',
    state: 'merged',
    component: 'iServer document-instance JSON',
    changed_condition: '`hSaveExecutionTime` is now invoked on both full-JSON and partial-JSON save paths',
    shared_consumers: 'react-report-editor (`DossierData.executionTime` via `updateDossierBulk`)',
    state_transition: '—',
    boundary: 'full JSON vs partial JSON',
    surfaces: PR_13466_SURFACES,
    regression_oracle: PR_13466_ORACLE,
    ...overrides,
  }
}
