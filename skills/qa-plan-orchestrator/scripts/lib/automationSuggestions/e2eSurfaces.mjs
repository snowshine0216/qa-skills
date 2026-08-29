// PURE: Library-authorable surfaces and GitHub-named skip coordinates.
import { cellText, isCiteable } from '../changeImpact/citeable.mjs'
import { mintNamedCoordinates } from '../changeImpact/mintKinds.mjs'

const MODE_CUES = Object.freeze({
  authoring: [/\bauthoring\b/i, /\beditor\b/i],
  consumption: [/\bconsumption\b/i, /\bjson[-\s]?consumer\b/i],
})

export function firstSegment(surface) {
  return String(surface ?? '').split(/[\s/-]/)[0]
}

export function isLibraryAuthorable(surface) {
  return firstSegment(surface) === 'Library'
}

export function namedCoordinates(row, platformMatrix) {
  return mintNamedCoordinates(row, platformMatrix).map((atom) => {
    const [surface, mode] = String(atom.subject).split('/')
    return { surface, mode: mode || null, subject: atom.subject }
  })
}

export function librarySurfaces(row, platformMatrix) {
  return [...new Set(namedCoordinates(row, platformMatrix)
    .map((entry) => entry.surface)
    .filter(isLibraryAuthorable))]
}

export function skipSurfaces(row, platformMatrix) {
  return [...new Set(namedCoordinates(row, platformMatrix)
    .map((entry) => entry.surface)
    .filter((surface) => !isLibraryAuthorable(surface)))]
}

export function namedModes(text) {
  return Object.keys(MODE_CUES).filter((mode) => MODE_CUES[mode].some((pattern) => pattern.test(text)))
}

export function modesForSurface(row, surface, spine) {
  const entry = (spine?.platform_matrix ?? []).find((item) => item.token === surface)
  const fromSpine = Array.isArray(entry?.modes) ? entry.modes : []
  const fromGithub = isCiteable(row.surfaces) ? namedModes(cellText(row.surfaces)) : []
  return [...new Set([...fromSpine, ...fromGithub].filter((mode) => mode === 'authoring' || mode === 'consumption'))]
}

export function skipReason(surface) {
  return `${firstSegment(surface)} is not Library; qa-wdio-author authors Library WDIO only`
}

export function justifiedLibraryOos(cifFindings, changeId, surface, mode) {
  return (cifFindings ?? []).some((row) => {
    if (cellText(row.status) !== 'oos' || cellText(row.kind) !== 'named-coordinate-drop') return false
    if (cellText(row.change_id) !== changeId) return false
    const subject = cellText(row.subject)
    return subject === `${surface}/${mode}` || subject === surface
  })
}
