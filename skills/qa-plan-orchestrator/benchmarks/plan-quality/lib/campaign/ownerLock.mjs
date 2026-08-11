const parseOwner = text => { try { return JSON.parse(text) } catch { return null } }

const ownerRecord = ({ token, pid, hostname, now }) => Object.freeze({
  schema_version: 1, token, pid, host: hostname, acquired_at: now(),
})

const isRecord = owner => owner?.schema_version === 1 && typeof owner.token === 'string' && Number.isInteger(owner.pid) && typeof owner.host === 'string' && Number.isFinite(Date.parse(owner.acquired_at))
const ownerError = message => new Error(`CAMPAIGN_OWNER_LOCK: ${message}`)

const readOwner = async ({ fs, path }) => {
  try { return parseOwner(await fs.readFile(path, 'utf8')) } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
}

const pathIsStale = async ({ fs, path, now, staleAfterMs }) => {
  try { return Date.parse(now()) - (await fs.stat(path)).mtimeMs > staleAfterMs } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

const inspectOwner = async ({ fs, path, now, hostname, isLocalProcessAlive, staleAfterMs }) => {
  const owner = await readOwner({ fs, path })
  if (owner === undefined) return Object.freeze({ state: 'absent', owner: null, reclaimable: false })
  if (isRecord(owner)) {
    if (owner.host !== hostname) return Object.freeze({ state: 'foreign', owner, reclaimable: false })
    if (isLocalProcessAlive(owner.pid)) return Object.freeze({ state: 'live-local', owner, reclaimable: false })
    return Object.freeze({ state: 'dead-local', owner, reclaimable: true })
  }
  if (owner?.host !== hostname) return Object.freeze({ state: 'foreign', owner, reclaimable: false })
  return Object.freeze({ state: 'malformed-local', owner, reclaimable: await pathIsStale({ fs, path, now, staleAfterMs }) })
}

const writeOwner = async ({ fs, path, record }) => {
  const handle = await fs.open(path, 'wx')
  try { await handle.writeFile(`${JSON.stringify(record)}\n`) } finally { await handle.close() }
}

const canonical = value => JSON.stringify(value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).toSorted().map(key => [key, value[key]])) : value)
const reclaimOwner = async ({ fs, path, record, expected }) => {
  const guardPath = `${path}.reclaiming`
  try { await writeOwner({ fs, path: guardPath, record }) } catch (error) {
    if (error?.code === 'EEXIST') { const active = ownerError('owner reclamation is active'); active.code = 'EOWNERACTIVE'; throw active }
    throw error
  }
  const quarantinePath = `${path}.quarantine-${record.token}`
  try {
    if (canonical(await readOwner({ fs, path })) !== canonical(expected)) { const error = ownerError('owner changed during reclamation'); error.code = 'EOWNERACTIVE'; throw error }
    await fs.rename(path, quarantinePath)
    const quarantined = await readOwner({ fs, path: quarantinePath })
    if (canonical(quarantined) !== canonical(expected)) {
      try { await fs.link(quarantinePath, path) } catch (error) { if (error?.code !== 'EEXIST') throw error }
      const error = ownerError('owner changed during reclamation'); error.code = 'EOWNERACTIVE'; throw error
    }
    await fs.rm(quarantinePath, { force: true })
  } finally {
    await fs.rm(quarantinePath, { force: true }).catch(() => {})
    await fs.rm(guardPath, { force: true }).catch(() => {})
  }
}

export const createOwnerLock = ({ fs, path, now, hostname, pid, isLocalProcessAlive, staleAfterMs = 300000, token = () => `${pid}-${Date.now()}-${Math.random().toString(16).slice(2)}` }) => {
  if (!fs || typeof fs.link !== 'function') throw ownerError('filesystem link boundary is required for successor restoration')
  const nextToken = typeof token === 'function' ? token : () => token
  const inspect = async () => inspectOwner({ fs, path, now, hostname, isLocalProcessAlive, staleAfterMs })
  const guardState = () => inspectOwner({ fs, path: `${path}.reclaiming`, now, hostname, isLocalProcessAlive, staleAfterMs })
  const rejectGuard = async record => {
    const guard = await guardState()
    if (guard.state === 'absent') return false
    if (guard.reclaimable) { await fs.rm(`${path}.reclaiming`, { force: true }); return false }
    const current = await readOwner({ fs, path }); if (current?.token === record.token) await fs.unlink(path).catch(() => {})
    const error = ownerError('owner reclamation is active'); error.code = 'EOWNERACTIVE'; throw error
  }
  const acquireRecord = async record => {
    try {
      await writeOwner({ fs, path, record })
      if (!await rejectGuard(record)) return Object.freeze({ ...record, reclaimed: false })
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
    }
    await rejectGuard(record)
    const state = await inspect()
    if (state.state === 'absent') return acquireRecord(record)
    if (state.state === 'foreign') throw ownerError('foreign owner requires operator recovery')
    if (!state.reclaimable) {
      const error = ownerError(state.state === 'live-local' ? 'active local owner' : 'malformed local owner requires operator recovery')
      error.code = 'EOWNERACTIVE'
      throw error
    }
    try { await reclaimOwner({ fs, path, record, expected: state.owner }) } catch (error) {
      if (error?.code === 'ENOENT') return acquireRecord(record)
      if (error?.code === 'EOWNERACTIVE') return acquireRecord(record)
      throw error
    }
    await writeOwner({ fs, path, record })
    return Object.freeze({ ...record, reclaimed: true })
  }
  const acquire = () => acquireRecord(ownerRecord({ token: nextToken(), pid, hostname, now }))
  const release = async ownerToken => {
    const owner = await readOwner({ fs, path })
    if (owner?.token !== ownerToken) return false
    try { await fs.unlink(path) } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
    return true
  }
  return Object.freeze({ acquire, release, inspect })
}
