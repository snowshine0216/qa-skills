// PURE: mint Change-impact finding atoms from generator-visible GitHub rows.
import {
  mintCollapsedTransitions,
  mintFallbacks,
  mintNamedCoordinates,
  mintUnboundOracle,
} from './mintKinds.mjs'

const atomKey = (atom) => `${atom.change_id}\0${atom.kind}\0${atom.subject}`

function dedup(atoms) {
  const seen = new Set()
  return atoms.filter((atom) => {
    const key = atomKey(atom)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function mintRow(row, platformMatrix) {
  return [
    ...mintNamedCoordinates(row, platformMatrix),
    ...mintCollapsedTransitions(row),
    ...mintUnboundOracle(row),
    ...mintFallbacks(row),
  ]
}

export function mintFindings(rows, platformMatrix = []) {
  const list = Array.isArray(rows) ? rows : []
  return dedup(list.flatMap((row) => mintRow(row, platformMatrix)))
}
