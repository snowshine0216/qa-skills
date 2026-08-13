import { createHash } from 'node:crypto'

const COMMIT = /^[0-9a-f]{40}$/
const fail = message => { throw new Error(`QPO_COMMIT_REPIN: ${message}`) }
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const parseJson = bytes => JSON.parse(Buffer.from(bytes).toString('utf8'))
const asMap = files => new Map((files instanceof Map ? [...files] : Object.entries(files ?? {})).map(([path, bytes]) => [path, Buffer.from(bytes)]))
const lanes = lock => Object.entries(lock?.cases ?? {}).flatMap(([caseId, record]) => (
  Object.entries(record?.lanes ?? {}).map(([lane, value]) => ({ caseId, lane, value }))
))
const laneLockPath = (lock, caseId, lane) => `${lock.frozen_root}/${caseId}/${lane}/ledger/lane-lock.json`
const requiredBytes = (files, path) => files.get(path) ?? fail(`missing pin file: ${path}`)
const relativeUnder = (root, path) => {
  if (path === root) return ''
  if (!path.startsWith(`${root}/`)) fail(`path escapes frozen root: ${path}`)
  return path.slice(root.length + 1)
}

export const frozenTreeDigest = ({ frozenRoot, files }) => {
  const rows = [...asMap(files)].filter(([path]) => path === frozenRoot || path.startsWith(`${frozenRoot}/`))
    .map(([path, bytes]) => ({ path, bytes }))
    .toSorted((left, right) => left.path.localeCompare(right.path))
  return sha(Buffer.concat(rows.map(row => Buffer.concat([
    Buffer.from(relativeUnder(frozenRoot, row.path)),
    Buffer.from('\0'),
    row.bytes,
    Buffer.from('\0'),
  ]))))
}

const rewriteManifest = ({ bytes, commit }) => {
  const value = structuredClone(parseJson(bytes))
  value.qpo_commit = commit
  return canonical(value)
}

const rewriteLaneLock = ({ bytes, commit, digests }) => {
  const value = structuredClone(parseJson(bytes))
  value.qpo_commit = commit
  for (const row of value.manifest_ledger ?? []) {
    if (digests.has(row.manifest_path)) row.manifest_digest = digests.get(row.manifest_path)
  }
  return canonical(value)
}

const rewritePins = ({ lock, files, commit }) => {
  const rewritten = new Map()
  const digests = new Map()
  for (const { value } of lanes(lock)) {
    for (const row of value.manifest_ledger ?? []) {
      const bytes = rewriteManifest({ bytes: requiredBytes(files, row.manifest_path), commit })
      rewritten.set(row.manifest_path, bytes)
      digests.set(row.manifest_path, sha(bytes))
    }
  }
  for (const { caseId, lane } of lanes(lock)) {
    const path = laneLockPath(lock, caseId, lane)
    rewritten.set(path, rewriteLaneLock({ bytes: requiredBytes(files, path), commit, digests }))
  }
  return { rewritten, digests }
}

const rebindLock = ({ lock, files, rewritten, digests, commit }) => {
  const next = structuredClone(lock)
  for (const { value } of lanes(next)) {
    value.qpo_commit = commit
    for (const row of value.manifest_ledger ?? []) row.manifest_digest = digests.get(row.manifest_path)
  }
  const merged = new Map(files)
  for (const [path, bytes] of rewritten) merged.set(path, bytes)
  for (const row of next.files ?? []) {
    const bytes = merged.get(row.path) ?? fail(`missing corpus file: ${row.path}`)
    row.sha256 = sha(bytes)
    row.byte_size = bytes.length
  }
  next.corpus_tree_digest = frozenTreeDigest({ frozenRoot: next.frozen_root, files: merged })
  return next
}

const issuance = lock => Object.freeze({
  schema_version: 2,
  issuer: 'plan-quality-node-lock',
  campaign: lock.campaign_id,
  path: `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${lock.campaign_id}/inputs.lock.json`,
  digest: sha(canonical(lock)),
  corpus_tree_digest: lock.corpus_tree_digest,
  status: 'issued',
  no_replace: true,
})

export const repinQpoCommit = ({ lock, files, commit }) => {
  if (lock?.schema_version !== 2) fail('schema v2 lock is required')
  if (!COMMIT.test(commit ?? '')) fail('commit must be a 40-character lowercase hex sha')
  const fileMap = asMap(files)
  const { rewritten, digests } = rewritePins({ lock, files: fileMap, commit })
  const next = rebindLock({ lock, files: fileMap, rewritten, digests, commit })
  return Object.freeze({
    lock: next,
    files: rewritten,
    receipt: issuance(next),
    ledger: Object.freeze({
      schema_version: 2,
      campaign: next.campaign_id,
      corpus_tree_digest: next.corpus_tree_digest,
      files: next.files,
    }),
  })
}
