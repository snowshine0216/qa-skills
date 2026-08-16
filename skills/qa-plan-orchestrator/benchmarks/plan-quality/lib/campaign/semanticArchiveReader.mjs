import { relative, resolve, sep } from 'node:path'

const SHA = /^[0-9a-f]{64}$/
const roles = Object.freeze({ 'generated-vs-golden': 'qa-plan-comparator', 'generated-vs-defects': 'qa-gap-analyzer' })
const freeze = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.values(value).forEach(freeze)
  return Object.freeze(value)
}
const immutable = value => freeze(structuredClone(value))
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const validIdentity = value => typeof value?.campaign === 'string' && typeof value?.case_id === 'string' && typeof value?.lane === 'string' && [value.campaign, value.case_id, value.lane].every(safePath) && Number.isInteger(value?.trial) && value.trial > 0 && Number.isInteger(value?.attempt) && value.attempt > 0
const safePath = value => typeof value === 'string' && value.length > 0 && !value.split(/[\\/]/).some(part => !part || part === '.' || part === '..')
const contained = (root, path) => {
  const item = relative(resolve(root), resolve(path))
  return item !== '' && !item.startsWith(`..${sep}`) && item !== '..' && !item.includes('..\\')
}
const validIds = ids => Array.isArray(ids) && ids.length > 0 && ids.every(id => typeof id === 'string' && id.length > 0) && new Set(ids).size === ids.length
const validReceipt = ({ receipt, destination, identity, judge, run }) => receipt?.schema_version === 1 && receipt?.issuer === 'plan-quality-semantic-archive' && receipt?.status === 'issued' && receipt?.created === true && receipt?.no_replace === true && receipt.destination === destination && same(receipt.identity, identity) && receipt.judge === judge && receipt.run === run && receipt.role === roles[judge] && SHA.test(receipt.source_digest ?? '') && receipt.source_digest === receipt.destination_digest && typeof receipt.source === 'string' && typeof receipt.artifact?.path === 'string' && SHA.test(receipt.artifact?.digest ?? '')
const sorted = files => files.toSorted((left, right) => left.relativePath.localeCompare(right.relativePath))
const sortedPaths = paths => paths.toSorted((left, right) => left.localeCompare(right))
const sameFiles = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const metadata = stat => ({ type: stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : 'other', dev: String(stat.dev), ino: String(stat.ino), nlink: String(stat.nlink), size: String(stat.size), mtimeNs: stat.mtimeNs?.toString?.() ?? String(stat.mtimeMs), ctimeNs: stat.ctimeNs?.toString?.() ?? String(stat.ctimeMs) })

const listFiles = async ({ fs, root, path = root }) => {
  const entries = await fs.readdir(path, { withFileTypes: true })
  const rows = await Promise.all(entries.map(async entry => {
    if (!safePath(entry.name) || entry.isSymbolicLink()) throw new Error('SEMANTIC_ARCHIVE_READER: archive symlink or unsafe path is forbidden')
    const child = `${path}/${entry.name}`
    if (!contained(root, child)) throw new Error('SEMANTIC_ARCHIVE_READER: archive path escapes destination')
    const stat = await fs.lstat(child, { bigint: true })
    if (stat.isSymbolicLink()) throw new Error('SEMANTIC_ARCHIVE_READER: archive symlink is forbidden')
    if (stat.isFile() && stat.nlink > 1n) throw new Error('SEMANTIC_ARCHIVE_READER: hard-linked archive files are forbidden')
    const canonical = await fs.realpath(child); const relativePath = relative(root, canonical)
    if (!contained(root, canonical) || canonical !== `${root}/${relativePath}`) throw new Error('SEMANTIC_ARCHIVE_READER: archive canonical path escapes destination')
    return stat.isDirectory() ? listFiles({ fs, root, path: canonical }) : stat.isFile() ? [{ relativePath, canonical, metadata: metadata(stat) }] : (() => { throw new Error('SEMANTIC_ARCHIVE_READER: archive entry must be a regular file') })()
  }))
  const listed = rows.flat().toSorted((left, right) => left.relativePath.localeCompare(right.relativePath))
  if (new Set(listed.map(row => `${row.metadata.dev}:${row.metadata.ino}`)).size !== listed.length) throw new Error('SEMANTIC_ARCHIVE_READER: hard-linked archive aliases are forbidden')
  return listed
}

const resultFile = ({ files, artifact, destination }) => {
  if (!contained(destination, artifact.path)) throw new Error('SEMANTIC_ARCHIVE_READER: result artifact escapes destination')
  const relativePath = relative(destination, artifact.path)
  if (artifact.path !== `${destination}/${relativePath}`) throw new Error('SEMANTIC_ARCHIVE_READER: result artifact must use its canonical destination path')
  if (!files.some(file => file.relativePath === relativePath)) throw new Error('SEMANTIC_ARCHIVE_READER: result artifact is absent')
  return relativePath
}

const parseResult = ({ bytes, role, expectedVerdictIds }) => {
  let result
  try { result = JSON.parse(Buffer.from(bytes).toString('utf8')) } catch { throw new Error('SEMANTIC_ARCHIVE_READER: result artifact is not JSON') }
  const ids = Object.keys(result?.verdicts ?? {}).toSorted()
  if (result?.role !== role || !sameFiles(ids, [...expectedVerdictIds].toSorted()) || !ids.every(id => ['covered', 'missing'].includes(result.verdicts[id]))) throw new Error('SEMANTIC_ARCHIVE_READER: result verdict contract failed')
  return result
}

export const createSemanticArchiveReader = ({ fs, hashBytes, hashDirectorySnapshot } = {}) => {
  if (![fs?.readdir, fs?.readFile, fs?.lstat, fs?.realpath, hashBytes, hashDirectorySnapshot].every(fn => typeof fn === 'function')) throw new Error('SEMANTIC_ARCHIVE_READER: injected filesystem and hash boundaries are required')
  const readSemanticArchive = async ({ destination, receipt, identity, judge, run, expectedVerdictIds } = {}) => {
    const capturedIdentity = immutable(identity)
    if (!validIds(expectedVerdictIds)) throw new Error('SEMANTIC_ARCHIVE_READER: expected verdict IDs must be unique and nonempty')
    if (!validIdentity(capturedIdentity) || !roles[judge] || !Number.isInteger(run) || run < 1 || !validReceipt({ receipt, destination, identity: capturedIdentity, judge, run })) throw new Error('SEMANTIC_ARCHIVE_READER: receipt identity, judge, run, and role must match')
    const destinationStat = await fs.lstat(destination, { bigint: true })
    if (destinationStat.isSymbolicLink()) throw new Error('SEMANTIC_ARCHIVE_READER: redirected archive destination is forbidden')
    const root = await fs.realpath(destination)
    const before = await listFiles({ fs, root })
    const captured = await Promise.all(before.map(async file => ({ ...file, bytes: await fs.readFile(file.canonical) })))
    const after = await listFiles({ fs, root })
    if (!sameFiles(before, after)) throw new Error('SEMANTIC_ARCHIVE_READER: archive changed while it was read')
    const files = sorted(captured.map(file => ({ ...file, digest: hashBytes(file.bytes) })))
    if (!files.every(file => SHA.test(file.digest ?? ''))) throw new Error('SEMANTIC_ARCHIVE_READER: archive file digest is invalid')
    const directoryDigest = hashDirectorySnapshot(files.map(file => ({ relativePath: file.relativePath, bytes: file.bytes })))
    if (!SHA.test(directoryDigest ?? '') || directoryDigest !== receipt.destination_digest || directoryDigest !== receipt.source_digest) throw new Error('SEMANTIC_ARCHIVE_READER: archive directory digest drift')
    const artifactPath = resultFile({ files, artifact: receipt.artifact, destination })
    const artifact = files.find(file => file.relativePath === artifactPath)
    if (artifact.digest !== receipt.artifact.digest) throw new Error('SEMANTIC_ARCHIVE_READER: result artifact digest drift')
    const results = parseResult({ bytes: artifact.bytes, role: roles[judge], expectedVerdictIds })
    const immutableFiles = files.map(file => ({ relativePath: file.relativePath, bytes: Array.from(file.bytes), digest: file.digest }))
    return immutable({ validation: { schema_version: 1, reader: 'semantic-archive-reader', current_bytes: true }, receipt, files: immutableFiles, results, directoryDigest })
  }
  return Object.freeze({ readSemanticArchive })
}
