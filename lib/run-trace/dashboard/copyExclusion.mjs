import { isCopyOfPriorOutput, isStagedOrSnapshotCopy } from '../artifactCopyAttribution.mjs'

const list = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

const locationOf = (artifact) => artifact.rel_path || artifact.path

/** Pure: earlier outs that are themselves not staging/snapshot clones. */
export function priorMaterialOutputs(artifacts) {
  return list(artifacts).flatMap((artifact) => {
    if (isStagedOrSnapshotCopy(locationOf(artifact))) return []
    const wrote = list(artifact.touched_by).some((touch) => touch.direction === 'out')
    return wrote
      ? [{ path: artifact.path, relPath: artifact.rel_path, sha256: artifact.sha256 }]
      : []
  })
}

/** Pure: this touch is a clone of an earlier material output, not this phase's work. */
export function isCopyOutTouch(artifact, touch, priorOutputs) {
  if (touch?.direction !== 'out') return false
  return isCopyOfPriorOutput({
    path: artifact.path,
    relPath: artifact.rel_path,
    sha256: artifact.sha256,
    priorOutputs,
  })
}

/** Pure: a copy is an input the phase consumed, not an output it produced. */
export function phaseCardTouch(artifact, touch, priorOutputs) {
  if (!isCopyOutTouch(artifact, touch, priorOutputs)) return touch
  return { ...touch, direction: 'in' }
}
