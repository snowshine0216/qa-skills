import { matchesSplit } from './split.mjs'

const byKey = (left, right) => left.key.localeCompare(right.key)

export const toRow = (record) => ({
  key: record.key,
  defectRelease: record.defectRelease,
  escalated: record.escalated,
  regression: record.regression,
  rcaClass: record.rcaClass,
  deliverySurface: [...record.deliverySurface],
  capability: [...record.capability],
  statusCategory: record.statusCategory,
})

const matchesClick = (record, click) => {
  if (click.kind === 'rank') return record[click.overlay].includes(click.slug)
  if (click.kind === 'volume') return record.defectRelease === click.defectRelease
  if (click.kind === 'leadTime') {
    return record.statusCategory === 'done' && record.defectRelease === click.defectRelease
  }
  if (click.kind === 'regression') {
    return record.regression === true && record.defectRelease === click.defectRelease
  }
  if (click.kind === 'rca') return record.rcaClass === click.rcaClass
  return false
}

const selectedRows = (records, click) =>
  records
    .filter((record) => matchesClick(record, click))
    .filter((record) => matchesSplit(record, click.split))
    .map(toRow)
    .toSorted(byKey)

export function membership(records, click) {
  if (click.kind === 'strip') return { forbidden: 'strip', rows: [] }
  return { rows: selectedRows(records, click) }
}
