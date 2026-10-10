import { isOthersRow, othersRow } from '../biIntake/others.mjs'
import { filterRows, sortRows } from './query.mjs'

export const buildOthersRows = (projection, filters) => Object.freeze(
  filters.view === 'no-progress' ? [] : sortRows(filterRows(
    (projection?.rows ?? []).filter(isOthersRow), filters), filters)
    .map((row) => othersRow(row, projection?.jiraBaseUrl)),
)
