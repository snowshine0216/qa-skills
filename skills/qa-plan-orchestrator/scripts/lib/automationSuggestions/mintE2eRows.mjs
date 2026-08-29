// PURE: e2e-coverage suggestion rows from generator-visible GitHub + spine.
import { cellText, isCiteable } from '../changeImpact/citeable.mjs'
import { mintUnboundOracle } from '../changeImpact/mintKinds.mjs'
import { mintSentinel } from './unitCases.mjs'
import {
  justifiedLibraryOos,
  librarySurfaces,
  modesForSurface,
  skipReason,
  skipSurfaces,
} from './e2eSurfaces.mjs'
import { collectTransitions, fixtureRole, modesForTransition } from './e2eTransitions.mjs'

const VISIBLE = new Set(['open', 'merged'])
const ACTION_CELLS = Object.freeze([
  'surfaces', 'state_transition', 'changed_condition', 'boundary', 'regression_oracle',
])
const DASH = '—'

function visibleRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter((row) => (
    VISIBLE.has(cellText(row?.state).toLowerCase())
  ))
}

function hasCiteableActionCell(row) {
  return ACTION_CELLS.some((name) => isCiteable(row?.[name]))
}

function oracleFor(row) {
  if (!isCiteable(row.regression_oracle)) return DASH
  return mintUnboundOracle(row)[0]?.subject || DASH
}

function skipRow(row, surface) {
  return {
    change_id: cellText(row.change_id),
    surface,
    mode: DASH,
    transition: DASH,
    oracle: DASH,
    sentinel: DASH,
    fixture_role: DASH,
    skip: skipReason(surface),
    state: cellText(row.state).toLowerCase(),
  }
}

function libraryRow(row, surface, mode, transition) {
  return {
    change_id: cellText(row.change_id),
    surface,
    mode,
    transition,
    oracle: oracleFor(row),
    sentinel: mintSentinel(row),
    fixture_role: fixtureRole(transition),
    skip: DASH,
    state: cellText(row.state).toLowerCase(),
  }
}

function mintLibrary(row, spine, cifFindings) {
  const transitions = collectTransitions(row, spine)
  if (transitions.length === 0) return []
  return librarySurfaces(row, spine?.platform_matrix).flatMap((surface) => {
    const available = modesForSurface(row, surface, spine)
    return transitions.flatMap((transition) => (
      modesForTransition(transition, available)
        .filter((mode) => !justifiedLibraryOos(cifFindings, cellText(row.change_id), surface, mode))
        .map((mode) => libraryRow(row, surface, mode, transition))
    ))
  })
}

function identityKey(row) {
  return [row.surface, row.mode, row.transition, row.oracle, row.sentinel].join('\0')
}

function mergeGroup(rows) {
  const named = [...new Set(rows.map((row) => row.fixture_role).filter((role) => role && role !== DASH))]
  if (named.length > 1) return rows
  const ids = [...new Set(rows.map((row) => row.change_id))].sort((a, b) => a.localeCompare(b))
  const stateById = Object.fromEntries(rows.map((row) => [row.change_id, row.state]))
  return [{
    ...rows[0],
    change_id: ids.join('; '),
    fixture_role: named[0] || DASH,
    state: stateById[ids[0]],
  }]
}

function mergeLibrary(rows) {
  const groups = new Map()
  for (const row of rows) {
    const key = identityKey(row)
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.values()].flatMap(mergeGroup)
}

export function mintE2eRows(rows, { spine = {}, cifFindings = [] } = {}) {
  const skip = []
  const library = []
  for (const row of visibleRows(rows)) {
    if (!hasCiteableActionCell(row)) continue
    skip.push(...skipSurfaces(row, spine.platform_matrix).map((surface) => skipRow(row, surface)))
    library.push(...mintLibrary(row, spine, cifFindings))
  }
  return [...mergeLibrary(library), ...skip]
}
