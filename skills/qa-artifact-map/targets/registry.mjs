// skills/qa-artifact-map/targets/registry.mjs
//
// Pure: pick a target config either by matching an output-folder path against
// each target's `pathPrefix`, or by exact name (`--target <name>`).

export function detectTarget(outputFolderAbsPath, targets) {
  const candidates = Array.isArray(targets) ? targets : []
  const path = String(outputFolderAbsPath || '')
  return candidates.find((target) => target && path.includes(target.pathPrefix)) || null
}

export function getTarget(name, targets) {
  const candidates = Array.isArray(targets) ? targets : []
  const match = candidates.find((target) => target && target.id === name)
  if (!match) {
    const known = candidates.map((target) => target && target.id).filter(Boolean).join(', ')
    throw new Error(`Unknown --target "${name}". Known targets: ${known || '(none registered)'}`)
  }
  return match
}
