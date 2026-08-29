// PURE: e2e transition and mode split without a mode×transition cross-product.
import { cellText, isCiteable } from '../changeImpact/citeable.mjs'

const STOP = new Set(['change', 'after', 'first', 'open', 'report', 'grid', 'with', 'that', 'this', 'from', 'into', 'when', 'only'])
const USER_CLAUSE = /pause|first open|open of|renders|footer/i
const INCREMENTAL = /filter|selector|after first open|incremental/i

function isStoreCopy(cell) {
  return /copies\b[\s\S]*\bstore\b/i.test(cell)
    || /omitted field/i.test(cell)
    || /\bdispatches\b/i.test(cell)
}

function splitOr(cell) {
  return cell.split(/\s+or\s+/i).map((part) => part.trim()).filter(Boolean)
}

function splitClauses(cell) {
  return String(cell ?? '').split(';').map((part) => part.trim()).filter((part) => isCiteable(part))
}

function stateTransitions(row) {
  const cell = cellText(row.state_transition)
  if (!isCiteable(cell) || isStoreCopy(cell)) return []
  return splitOr(cell)
}

function dimensionValue(entry) {
  return typeof entry === 'string' ? entry : cellText(entry?.value)
}

export function dimensionValues(spine) {
  return (spine?.dimensions ?? []).flatMap((dimension) => (
    (dimension.values ?? []).map(dimensionValue).filter(Boolean)
  ))
}

function distinctiveTokens(value) {
  return String(value).toLowerCase().split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 5 && !STOP.has(token))
}

export function implicates(row, value) {
  const hay = `${cellText(row.surfaces)}\n${cellText(row.changed_condition)}`.toLowerCase()
  if (hay.includes(String(value).toLowerCase())) return true
  return distinctiveTokens(value).some((token) => hay.includes(token))
}

function changedConditionTransitions(row) {
  if (!isCiteable(row.changed_condition)) return []
  return splitClauses(row.changed_condition).filter((clause) => USER_CLAUSE.test(clause))
}

function pushUnique(list, value) {
  if (!value || list.includes(value)) return list
  return [...list, value]
}

export function collectTransitions(row, spine) {
  const named = [
    ...stateTransitions(row),
    ...dimensionValues(spine).filter((value) => implicates(row, value)),
  ]
  return changedConditionTransitions(row).reduce(pushUnique, named)
}

export function modesForTransition(transition, available) {
  const modes = Array.isArray(available) ? available : []
  const text = String(transition ?? '').toLowerCase()
  if (/pause/.test(text)) return modes.filter((mode) => mode === 'authoring')
  if (INCREMENTAL.test(text)) return modes.filter((mode) => mode === 'consumption')
  return modes.length ? modes : ['—']
}

export function fixtureRole(transition) {
  const text = String(transition ?? '').toLowerCase()
  if (/\bfilter\b/.test(text)) return 'filter-grid'
  if (/\bselector\b/.test(text)) return 'selector-grid'
  return 'normal-grid'
}
