import { canonicalJson } from './identity.mjs'

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value ?? {}))
}

function decisionList(decisions) {
  if (!decisions) return []
  return Array.isArray(decisions) ? decisions : Object.values(decisions)
}

function inMenuKeys(spine) {
  const keys = new Set()
  for (const entry of spine?.platform_matrix || []) {
    for (const mode of entry.modes || []) {
      keys.add(canonicalJson({ token: entry.token, mode }))
    }
  }
  return keys
}

function platformCoords(item) {
  return (item?.coverage_coordinates || [])
    .filter((entry) => entry && (entry.kind === 'platform' || (entry.token && entry.mode)))
    .map((entry) => ({ kind: 'platform', token: entry.token, mode: entry.mode }))
}

function selectedChoice(item) {
  return (item?.choices || []).find((choice) => choice.choice_id === item.selected_choice_id) || null
}

function applicabilityDecisionOf(item) {
  if (item?.status !== 'accepted' || item?.implicated_property !== 'applicability') return null
  const choice = selectedChoice(item)
  if (item.closing_value?.decision) return item.closing_value.decision
  if (choice?.closing_value?.decision) return choice.closing_value.decision
  if (choice?.impact === 'not_applicable') return 'not_applicable'
  return null
}

function coordKey(coord) {
  return canonicalJson({ token: coord.token, mode: coord.mode })
}

function rowMatches(row, coord) {
  if (!row) return false
  return row.token === coord.token && row.mode === coord.mode
}

function stampMatchingRows(rows, coord, status) {
  if (!Array.isArray(rows)) return rows
  return rows.map((row) => (rowMatches(row, coord) ? { ...row, status } : row))
}

function stampDimensions(dimensions, coord, status) {
  if (!Array.isArray(dimensions)) return dimensions
  return dimensions.map((row) => {
    if (rowMatches(row, coord)) return { ...row, status }
    if (!Array.isArray(row.values)) return row
    return {
      ...row,
      values: row.values.map((value) => (
        value && typeof value === 'object' && rowMatches(value, coord)
          ? { ...value, status }
          : value
      )),
    }
  })
}

function pushOutOfScope(spine, coord) {
  const current = Array.isArray(spine['out-of-scope']) ? spine['out-of-scope'] : []
  if (current.some((row) => rowMatches(row, coord))) return current
  return [...current, { kind: 'platform', token: coord.token, mode: coord.mode }]
}

function applyNotApplicable(spine, coord) {
  return {
    ...spine,
    'out-of-scope': pushOutOfScope(spine, coord),
    expanded: stampMatchingRows(spine.expanded, coord, 'out-of-scope'),
    dimensions: stampDimensions(spine.dimensions, coord, 'out-of-scope'),
    unconfirmed: stampMatchingRows(spine.unconfirmed, coord, 'out-of-scope'),
  }
}

function applyInScope(spine, coord) {
  return {
    ...spine,
    unconfirmed: stampMatchingRows(spine.unconfirmed, coord, 'confirmed'),
    expanded: stampMatchingRows(spine.expanded, coord, 'confirmed'),
    dimensions: stampDimensions(spine.dimensions, coord, 'confirmed'),
  }
}

export function overlayAcceptedApplicability(spine, decisions) {
  const next = cloneJson(spine)
  const menu = inMenuKeys(next)
  let overlaid = next
  for (const item of decisionList(decisions)) {
    const decision = applicabilityDecisionOf(item)
    if (!decision) continue
    for (const coord of platformCoords(item)) {
      if (!menu.has(coordKey(coord))) continue
      if (decision === 'not_applicable') overlaid = applyNotApplicable(overlaid, coord)
      if (decision === 'in_scope') overlaid = applyInScope(overlaid, coord)
    }
  }
  return overlaid
}
