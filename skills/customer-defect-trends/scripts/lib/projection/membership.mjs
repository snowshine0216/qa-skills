import { parseBuildNumber } from '../series/buildNumber.mjs'
import { matchesSplit } from './split.mjs'

const byKey = (left, right) => left.key.localeCompare(right.key)

const decisionStates = (decision) => {
  if (!decision) return null
  return {
    deliverySurface: decision.deliverySurface?.state ?? null,
    capability: decision.capability?.state ?? null,
    rca: decision.rca?.state ?? null,
  }
}

export const toRow = (record) => {
  const row = {
    key: record.key,
    defectRelease: record.defectRelease,
    reportBuild: typeof record.reportBuild === 'string' ? record.reportBuild : '',
    escalated: record.escalated,
    regression: record.regression,
    rcaClass: record.rcaClass,
    deliverySurface: [...record.deliverySurface],
    capability: [...record.capability],
    statusCategory: record.statusCategory,
  }
  const decision = decisionStates(record.decision)
  return decision ? { ...row, decision } : row
}

const matchesClick = (record, click) => {
  if (click.kind === 'rank') return record[click.overlay].includes(click.slug)
  if (click.kind === 'volume') return record.defectRelease === click.defectRelease
  if (click.kind === 'generated') {
    return parseBuildNumber(record.reportBuild).calendar === click.defectRelease
  }
  if (click.kind === 'leadTime') {
    return record.statusCategory === 'done' && record.defectRelease === click.defectRelease
  }
  if (click.kind === 'regression') {
    return record.regression === true && record.defectRelease === click.defectRelease
  }
  if (click.kind === 'rca') return record.rcaClass === click.rcaClass
  return false
}

const splitField = (split) => (typeof split === 'string' ? split : split?.kind)

const matchesRcaSide = (record, click) => {
  const side = click.side
  if (side == null || side === 'all') return true
  const field = splitField(click.split)
  if (!field) return true
  if (side === 'yes' || side === true) return record[field] === true
  if (side === 'no' || side === false) return record[field] === false
  return true
}

const matchesClickSplit = (record, click) => {
  if (click.kind === 'rca') return matchesRcaSide(record, click)
  return matchesSplit(record, click.split)
}

const selectedRows = (records, click) =>
  records
    .filter((record) => matchesClick(record, click))
    .filter((record) => matchesClickSplit(record, click))
    .map(toRow)
    .toSorted(byKey)

export function membership(records, click) {
  if (click.kind === 'strip') return { forbidden: 'strip', rows: [] }
  return { rows: selectedRows(records, click) }
}
