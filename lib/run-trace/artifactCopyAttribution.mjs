const posix = (value) => String(value ?? '').replaceAll('\\', '/')

export function basenameOf(path) {
  const parts = posix(path).split('/').filter(Boolean)
  return parts[parts.length - 1] || ''
}

export function isStagedOrSnapshotCopy(relPath) {
  const text = posix(relPath)
  return text.startsWith('.staging/wiki/') || text.startsWith('sources/')
    || text.includes('/.staging/wiki/') || text.includes('/sources/')
}

const locationOf = ({ path, relPath }) => relPath || posix(path)

/**
 * Pure: a later path is a clone of an earlier output, not a new producer.
 * Wiki compile and live snapshots copy evidence under new directories; the
 * dashboard must not list those basenames as the copying phase's outputs.
 */
export function isCopyOfPriorOutput({ path, relPath, sha256, priorOutputs = [] } = {}) {
  const name = basenameOf(path)
  if (!name) return false
  const location = locationOf({ path, relPath })
  const staged = isStagedOrSnapshotCopy(location)
  const hash = typeof sha256 === 'string' && sha256.length > 0 ? sha256 : null
  return priorOutputs.some((prior) => {
    if (basenameOf(prior.path) !== name) return false
    if (isStagedOrSnapshotCopy(locationOf(prior))) return false
    if (posix(prior.path) === posix(path)) return false
    if (hash && prior.sha256 && hash === prior.sha256) return true
    return staged
  })
}
