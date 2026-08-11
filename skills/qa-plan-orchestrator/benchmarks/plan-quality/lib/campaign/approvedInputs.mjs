const SHA = /^[0-9a-f]{64}$/
const freeze = value => { if (value && typeof value === 'object' && !ArrayBuffer.isView(value) && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const laneFor = (lock, identity) => lock?.cases?.[identity?.case_id]?.lanes?.[identity?.lane]
  ?? (lock?.case_id === identity?.case_id && lock?.lane === identity?.lane ? lock : null)
const receiptValid = ({ receipt, lockPath, lockDigest, identity }) => receipt?.schema_version === 1
  && receipt?.issuer === 'plan-quality-node-lock' && receipt?.campaign === identity?.campaign
  && receipt?.path === lockPath && receipt?.digest === lockDigest && receipt?.status === 'issued' && receipt?.no_replace === true
const artifactsFor = lane => Object.freeze([
  ...Object.entries(lane?.families ?? {}).flatMap(([family, record]) => record?.status === 'frozen' ? (record.files ?? []).map(file => ({ kind: family, path: file.path, sha256: file.sha256 })) : []),
])
const manifestRows = lane => Array.isArray(lane?.manifest_ledger) ? lane.manifest_ledger : []
const selectedManifest = (lane, identity) => {
  const rows = manifestRows(lane)
  const trials = new Set(rows.map(row => row?.trial))
  if (!rows.length || trials.size !== rows.length || rows.some(row => !Number.isInteger(row?.trial) || row.trial < 1 || typeof row.manifest_path !== 'string' || !SHA.test(row.manifest_digest ?? ''))) return null
  const matches = rows.filter(row => row.trial === identity?.trial)
  return matches.length === 1 ? matches[0] : null
}
const validLane = lane => typeof lane?.as_of === 'string' && /^[0-9a-f]{40}$/.test(lane?.qpo_commit ?? '')
  && typeof lane?.knowledge_root === 'string'
  && SHA.test(lane?.knowledge_digest ?? '') && typeof lane?.knowledge_provenance_id === 'string'
  && !Object.hasOwn(lane ?? {}, 'orchestrator_receipt_path')
  && Array.isArray(artifactsFor(lane)) && artifactsFor(lane).length > 0 && artifactsFor(lane).every(row => typeof row.path === 'string' && SHA.test(row.sha256 ?? ''))
const failure = message => { throw new Error(`CAMPAIGN_RUNTIME: approved input receipt ${message}`) }

const resolveLaneCoordinates = async ({ lock, lane, manifest, resolveTrackedPath }) => {
  if (lock?.schema_version !== 2) return { ...lane, manifest_path: manifest.manifest_path, manifest_digest: manifest.manifest_digest }
  if (typeof resolveTrackedPath !== 'function') failure('schema v2 requires a tracked corpus coordinate resolver')
  const resolvePath = path => resolveTrackedPath({ lock, path })
  const files = async record => record?.status === 'frozen' ? { ...record, ...(Array.isArray(record.files) ? { files: await Promise.all(record.files.map(async file => ({ ...file, path: await resolvePath(file.path) }))) } : {}), ...(record.primary ? { primary: { ...record.primary, path: await resolvePath(record.primary.path) } } : {}) } : record
  const families = Object.fromEntries(await Promise.all(Object.entries(lane.families ?? {}).map(async ([name, record]) => [name, await files(record)])))
  return { ...lane, families, manifest_coordinate: manifest.manifest_path, manifest_path: await resolvePath(manifest.manifest_path), manifest_digest: manifest.manifest_digest, ...(typeof lane.knowledge_root === 'string' ? { knowledge_coordinate: lane.knowledge_root, knowledge_root: await resolvePath(lane.knowledge_root) } : {}) }
}

export const createApprovedInputReader = ({ fs, hashBytes, validateInputLock, resolveTrackedPath, allowLegacyFixture = false }) => {
  if (!fs || typeof fs.readFile !== 'function' || ![hashBytes, validateInputLock].every(fn => typeof fn === 'function')) throw new Error('CAMPAIGN_RUNTIME: approved input reader requires read, digest, and lock validation boundaries')
  const readApprovedInputs = async ({ lockPath, receiptPath, identity }) => {
    const [lockBytes, receiptBytes] = await Promise.all([fs.readFile(lockPath), fs.readFile(receiptPath).catch(() => failure('is missing'))])
    const lockDigest = hashBytes(lockBytes)
    if (!SHA.test(lockDigest)) failure('digest is invalid')
    let lock; let receipt
    try { lock = JSON.parse(Buffer.from(lockBytes).toString('utf8')); receipt = JSON.parse(Buffer.from(receiptBytes).toString('utf8')) } catch { failure('or lock is not valid JSON') }
    if (!receiptValid({ receipt, lockPath, lockDigest, identity })) failure('is forged, changed, or foreign')
    if (lock?.schema_version !== 2 && !allowLegacyFixture) failure('must be schema v2')
    const lane = laneFor(lock, identity)
    if (!lane) failure('does not contain the requested case and lane')
    const manifest = selectedManifest(lane, identity)
    if (!validLane(lane) || !manifest) failure('is missing the exact trial manifest ledger row or required lane coordinates')
    const checked = await validateInputLock(lock)
    if (checked?.ok !== true) failure('input lock validation failed')
    const resolvedLane = await resolveLaneCoordinates({ lock, lane, manifest, resolveTrackedPath })
    return Object.freeze({ lockPath, lockBytes: Buffer.from(lockBytes), lockDigest, lock: immutable(lock), lane: immutable(resolvedLane), expectedArtifacts: immutable(artifactsFor(resolvedLane)) })
  }
  return Object.freeze({ readApprovedInputs })
}
