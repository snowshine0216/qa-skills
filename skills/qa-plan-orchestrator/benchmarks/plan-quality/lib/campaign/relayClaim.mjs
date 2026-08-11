const failure = message => { throw new Error(`RELAY_CLAIM: ${message}`) }
const freeze = value => Object.freeze(structuredClone(value))
const canonicalize = value => Array.isArray(value) ? value.map(canonicalize) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).toSorted().map(key => [key, canonicalize(value[key])])) : value
const canonical = value => JSON.stringify(canonicalize(value))
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const missing = error => error?.code === 'ENOENT'
const SHA = /^[0-9a-f]{64}$/
const iso = value => typeof value === 'string' && !Number.isNaN(Date.parse(value))

export const createRelayClaimStore = ({ fs, root, publisher: _publisher, hashBytes, now, withClaimLock, atomicCreate, atomicReplace }) => {
  if (!fs || !['mkdir', 'readFile', 'writeFile'].every(name => typeof fs[name] === 'function') || typeof root !== 'string' || !root || typeof hashBytes !== 'function' || typeof now !== 'function' || typeof withClaimLock !== 'function' || typeof atomicReplace !== 'function') failure('durable filesystem, lock, atomic publication, root, hash, and clock boundaries are required')
  const keyFor = request => hashBytes(Buffer.from(canonical({ path: request?.manifest_path ?? request?.path, digest: request?.manifest_digest, identity: request?.identity })))
  const indexPath = key => `${root}/${key}.index.json`
  const claimPath = id => `${root}/${id}.json`
  const read = async path => JSON.parse(await fs.readFile(path, 'utf8'))
  const bytesFor = value => Buffer.from(`${JSON.stringify(value)}\n`)
  const writeInitial = async (path, value) => {
    const bytes = bytesFor(value)
    if (typeof atomicCreate === 'function') {
      const created = await atomicCreate(path, bytes)
      if (created?.created !== false) return created
      const current = await fs.readFile(path)
      if (Buffer.from(current).equals(bytes)) return { created: false, reused: true }
      failure(`permanent drift at ${path}`)
    }
    return fs.writeFile(path, bytes, { flag: 'wx' })
  }
  const replace = async (path, value) => {
    const bytes = bytesFor(value)
    return atomicReplace(path, bytes, hashBytes(Buffer.from(`${path}:${now()}`)))
  }
  const present = value => freeze({ ...value, claim_root: root, claim_path: claimPath(value.claimId), completion_receipt_path: `${root}/receipts/${value.claimId}/completion.json`, adjudication_receipt_path: `${root}/receipts/${value.claimId}/confirmed-not-dispatched.json`, claim_digest: hashBytes(Buffer.from(canonical(value))) })
  const load = async id => present(await read(claimPath(id)))
  const orphanMatches = ({ orphan, key, ordinal, request }) => orphan?.claimId === `${key}-${ordinal}` && orphan?.ordinal === ordinal
    && orphan?.state === 'claimed' && same(orphan.identity, request.identity) && canonical(orphan.request) === canonical(request)
  const claim = async request => {
    if (request?.status !== 'pending' || !(request?.manifest_path ?? request?.path) || !SHA.test(request?.manifest_digest ?? '') || !request?.identity?.campaign || !request?.identity?.case_id || !request?.identity?.lane || !Number.isInteger(request.identity?.trial) || !Number.isInteger(request.identity?.attempt)) failure('a same-attempt pending manifest request with a current digest is required')
    const key = keyFor(request); await fs.mkdir(root, { recursive: true }); return withClaimLock(`key-${key}`, async () => {
    const index = await read(indexPath(key)).catch(error => missing(error) ? { key, claimIds: [] } : Promise.reject(error))
    const claims = await Promise.all(index.claimIds.map(load))
    const current = claims.at(-1)
    const ordinal = (current?.ordinal ?? 0) + 1
    const canRecoverOrphan = index.claimIds.length === 0 || current?.state === 'failed' && request.authorized_retry === true
    const orphan = canRecoverOrphan ? await load(`${key}-${ordinal}`).catch(error => missing(error) ? null : Promise.reject(error)) : null
    if (orphan && !orphanMatches({ orphan, key, ordinal, request })) failure('orphan claim does not match the exact retry')
    const normalizedIndex = orphan ? { ...index, claimIds: [...index.claimIds, orphan.claimId] } : index
    if (orphan) { await replace(indexPath(key), normalizedIndex); return orphan }
    if (current && current.state !== 'failed') {
      return current
    }
    if (current && request.authorized_retry !== true) {
      return current
    }
    const claimId = `${key}-${ordinal}`
    const value = { claimId, request: freeze(request), identity: freeze(request.identity), ordinal, state: 'claimed', created_at: now() }
    await writeInitial(claimPath(claimId), value)
    await replace(indexPath(key), { ...normalizedIndex, claimIds: [...normalizedIndex.claimIds, claimId] })
    return present(value)
    })
  }
  const markDispatching = async (claimId, dispatchIdentity) => {
    return withClaimLock(`claim-${claimId}`, async () => {
    const current = await load(claimId)
    if (current.state === 'completed') return current
    if (current.state === 'dispatching') return freeze({ ...current, code: 'DISPATCH_UNCERTAIN' })
    if (current.state !== 'claimed' || !dispatchIdentity) failure('only a claimed manifest can begin dispatch')
    const next = { ...current, state: 'dispatching', dispatch_identity: dispatchIdentity, dispatching_at: now() }
    await replace(claimPath(claimId), next); return present(next)
    })
  }
  const complete = async (claimId, receipt) => {
    return withClaimLock(`claim-${claimId}`, async () => {
    const current = await load(claimId)
    const path = current.request.manifest_path ?? current.request.path
    if (current.state !== 'dispatching' || receipt?.schema_version !== 1 || receipt?.issuer !== 'plan-quality-parent-operator-boundary' || receipt?.status !== 'completed' || receipt?.no_replace !== true || !same(receipt?.identity, current.identity) || receipt?.claim_id !== claimId || receipt?.manifest_path !== path || receipt?.manifest_digest !== current.request.manifest_digest || receipt?.dispatch_identity !== current.dispatch_identity) failure('completion receipt does not match dispatching claim')
    const next = { ...current, state: 'completed', receipt: freeze(receipt), completed_at: now() }
    await replace(claimPath(claimId), next); return present(next)
    })
  }
  const adjudicateFailure = async (claimId, receipt) => {
    return withClaimLock(`claim-${claimId}`, async () => {
    const current = await load(claimId)
    const path = current.request.manifest_path ?? current.request.path
    if (current.state !== 'dispatching' || receipt?.schema_version !== 1 || receipt?.issuer !== 'plan-quality-parent-operator-boundary' || receipt?.no_replace !== true || !receipt?.operator_id || !iso(receipt?.decided_at) || !same(receipt?.identity, current.identity) || receipt?.claim_id !== claimId || receipt?.manifest_path !== path || receipt?.manifest_digest !== current.request.manifest_digest || receipt?.status !== 'confirmed_not_dispatched' || receipt?.no_child_receipt_proof !== true) failure('only matching confirmed-not-dispatched receipts may halt a dispatch')
    const next = { ...current, state: 'failed', receipt: freeze(receipt), failed_at: now() }
    await replace(claimPath(claimId), next); return present(next)
    })
  }
  return Object.freeze({ claim, markDispatching, complete, adjudicateFailure, inspect: load })
}
