import { dirname, join, relative, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const SHA = /^[0-9a-f]{64}$/
const failure = message => { throw new Error(`PORTABLE_FROZEN_CORPUS: ${message}`) }
const contained = (root, path) => { const child = relative(root, path); return child !== '' && !child.startsWith('..') && !child.startsWith('/') }
const CORPUS_PREFIX = 'skills/qa-plan-orchestrator/benchmarks/plan-quality'
const forbiddenKey = key => /(?:answer(?:[_-]?(?:sets?|key))?|golden|defect[_-]?oracle|expected[_-]?scenarios?|secret|credentials?|password|authorization(?:[_-]?header)?|access[_-]?tokens?|api[_-]?tokens?|cookie|webhook[_-]?url|raw[_-]?provider)/i.test(key)
const forbiddenText = text => /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bBearer\s+[A-Za-z0-9._~+/=-]{16,}|(?:access|api)[_-]?token\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{16,}|\bwith credentials\s+`[^`\r\n]+`\s*\/\s*`[^`\r\n]+`|\b(?:answer(?:[_-]?(?:sets?|key))?|golden[_-]?answer|expected[_-]?scenario)\s*[:=]|https:\/\/hooks\.(?:slack|office)\.com\/)/i.test(text)
const allowedName = name => /^(?:[A-Z][A-Z0-9]+-\d+\/[a-z][a-z0-9_]*\/(?:source|native|audit|receipts|manifests|ledger)\/.+|[A-Z][A-Z0-9]+-\d+\/[a-z][a-z0-9_]*\/(?:lane-lock|(?:trial-\d+\.)?manifest|(?:aggregate-)?receipt|(?:input-)?ledger)\.json)$/.test(name)
const safeName = name => typeof name === 'string' && !name.startsWith('/') && !name.split('/').some(part => !part || part === '.' || part === '..')
const assertPublishableJson = value => {
  if (typeof value === 'string') { if (forbiddenText(value)) failure('publication contains credential- or answer-like text'); return }
  if (Array.isArray(value)) return value.forEach(assertPublishableJson)
  if (!value || typeof value !== 'object') return
  for (const [key, child] of Object.entries(value)) {
    if (forbiddenKey(key)) failure(`publication contains forbidden field: ${key}`)
    assertPublishableJson(child)
  }
}
const prepareBytes = bytes => {
  try {
    const value = JSON.parse(Buffer.from(bytes).toString('utf8'))
    assertPublishableJson(value)
    return Buffer.from(bytes)
  } catch (error) {
    if (error?.message?.startsWith('PORTABLE_FROZEN_CORPUS:')) throw error
    const text = Buffer.from(bytes).toString('utf8')
    if (forbiddenText(text)) failure('publication contains credential-like text')
    return Buffer.from(bytes)
  }
}

export const portableCorpusRoot = campaignId => {
  if (typeof campaignId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(campaignId)) failure('campaign id is not segment-safe')
  return `${CORPUS_PREFIX}/campaigns/${campaignId}/frozen-inputs`
}

export const resolvePortableCorpusPath = ({ repositoryRoot, lock, path }) => {
  const root = assertRoot({ repositoryRoot, campaignId: lock?.campaign_id, root: lock?.frozen_root, sourceCampaign: lock?.source_campaign })
  if (!safeName(path) || (path !== lock.frozen_root && !path.startsWith(`${lock.frozen_root}/`))) failure('portable coordinate is unsafe')
  const absolute = resolve(repositoryRoot, path)
  if (absolute !== root && !contained(root, absolute)) failure('portable coordinate escapes frozen root')
  return absolute
}

const assertRoot = ({ repositoryRoot, campaignId, root, sourceCampaign }) => {
  const expected = portableCorpusRoot(sourceCampaign || campaignId)
  if (root !== expected) failure('schema v2 frozen root must be repository-relative')
  const absolute = resolve(repositoryRoot, root)
  if (!contained(resolve(repositoryRoot), absolute)) failure('frozen root escapes repository')
  return absolute
}
const fileTree = async ({ fs, root }) => {
  const rootInfo = await fs.lstat(root).catch(() => failure('frozen root is missing'))
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) failure('frozen root is not a real directory')
  const walk = async directory => (await Promise.all((await fs.readdir(directory, { withFileTypes: true })).map(async entry => {
    const path = join(directory, entry.name)
    if (entry.isSymbolicLink()) failure(`symlink is forbidden: ${path}`)
    if (entry.isDirectory()) return walk(path)
    if (!entry.isFile()) failure(`non-file corpus entry: ${path}`)
    return [path]
  }))).flat()
  return (await walk(root)).toSorted()
}
const treeDigest = ({ hashBytes, root, rows }) => hashBytes(Buffer.concat(rows.map(row => Buffer.concat([Buffer.from(relative(root, row.path)), Buffer.from('\0'), row.bytes, Buffer.from('\0')]))))
const requiredRow = row => typeof row?.path === 'string' && SHA.test(row?.sha256 ?? '') && Number.isInteger(row?.byte_size) && row.byte_size >= 0

const inspect = async ({ fs, hashBytes, repositoryRoot, lock }) => {
  if (lock?.schema_version !== 2 || lock?.kind !== 'qpo-portable-frozen-input-lock') failure('schema v2 lock is required')
  const root = assertRoot({ repositoryRoot, campaignId: lock.campaign_id, root: lock.frozen_root, sourceCampaign: lock.source_campaign })
  if (!Array.isArray(lock.files) || lock.files.length === 0 || lock.files.some(row => !requiredRow(row))) failure('file ledger is malformed')
  const rows = await Promise.all((await fileTree({ fs, root })).map(async path => ({ path, bytes: await fs.readFile(path) })))
  const ledger = lock.files.map(row => ({ ...row })).toSorted((left, right) => left.path.localeCompare(right.path))
  if (new Set(ledger.map(row => row.path)).size !== ledger.length) failure('file ledger has duplicate coordinates')
  const expectedPaths = new Set(ledger.map(row => row.path))
  const accounted = rows.map(({ path, bytes }) => {
    const coordinate = relative(resolve(repositoryRoot), path)
    if (!safeName(coordinate) || !coordinate.startsWith(`${lock.frozen_root}/`)) failure(`unsafe corpus coordinate: ${coordinate}`)
    const entry = ledger.find(row => row.path === coordinate)
    if (!entry) failure(`extra corpus file: ${coordinate}`)
    if (entry.byte_size !== bytes.length || entry.sha256 !== hashBytes(bytes)) failure(`file drift: ${coordinate}`)
    return Object.freeze({ path: coordinate, sha256: entry.sha256, byte_size: entry.byte_size })
  }).toSorted((left, right) => left.path.localeCompare(right.path))
  if (accounted.length !== expectedPaths.size || accounted.some(row => !expectedPaths.has(row.path))) failure('missing corpus file')
  const digest = treeDigest({ hashBytes, root, rows: rows.toSorted((left, right) => left.path.localeCompare(right.path)) })
  if (!SHA.test(lock.corpus_tree_digest ?? '') || lock.corpus_tree_digest !== digest) failure('corpus tree digest drift')
  return Object.freeze({ ok: true, root: lock.frozen_root, treeDigest: digest, files: Object.freeze(accounted) })
}

const publish = async ({ fs, hashBytes, repositoryRoot, campaignId, destination, files }) => {
  const root = assertRoot({ repositoryRoot, campaignId, root: relative(resolve(repositoryRoot), resolve(destination)) })
  const entries = Object.entries(files ?? {})
  if (!entries.length || entries.some(([name, bytes]) => !safeName(name) || !allowedName(name) || forbiddenKey(name) || !(bytes instanceof Uint8Array))) failure('publication contains an unallowlisted artifact')
  const prepared = entries.toSorted(([left], [right]) => left.localeCompare(right))
    .map(([name, bytes]) => [name, prepareBytes(bytes)])
  const published = prepared.map(([name, bytes]) => Object.freeze({ path: `${portableCorpusRoot(campaignId)}/${name}`, sha256: hashBytes(bytes), byte_size: bytes.length }))
  if (await fs.lstat(root).then(() => true, error => error?.code === 'ENOENT' ? false : Promise.reject(error))) {
    const existing = await fileTree({ fs, root })
    const expected = new Map(prepared.map(([name, bytes]) => [name, bytes]))
    const identical = existing.length === expected.size && (await Promise.all(existing.map(async path => {
      const name = relative(root, path); const bytes = expected.get(name)
      return bytes && Buffer.from(await fs.readFile(path)).equals(bytes)
    }))).every(Boolean)
    if (!identical) failure('destination replacement refused')
    return Object.freeze({ root: portableCorpusRoot(campaignId), files: Object.freeze(published) })
  }
  const staging = `${root}.publish-${randomUUID()}`
  try {
    for (const [name, bytes] of prepared) {
      const destinationPath = join(staging, name)
      if (!contained(staging, destinationPath)) failure('publication escapes corpus root')
      await fs.mkdir(dirname(destinationPath), { recursive: true })
      await fs.writeFile(destinationPath, bytes, { flag: 'wx' })
    }
    await fs.rename(staging, root).catch(error => ['EEXIST', 'ENOTEMPTY'].includes(error?.code) ? failure('destination replacement refused') : Promise.reject(error))
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true }).catch(() => {})
    throw error
  }
  return Object.freeze({ root: portableCorpusRoot(campaignId), files: Object.freeze(published) })
}

export const createPortableFrozenCorpus = ({ fs, hashBytes }) => {
  if (!fs || !['lstat', 'readdir', 'readFile', 'writeFile', 'mkdir', 'rename', 'rm'].every(name => typeof fs[name] === 'function') || typeof hashBytes !== 'function') failure('filesystem and digest boundaries are required')
  return Object.freeze({ inspect: args => inspect({ fs, hashBytes, ...args }), validateCorpus: args => inspect({ fs, hashBytes, ...args }), publish: args => publish({ fs, hashBytes, ...args }), publishCorpus: args => publish({ fs, hashBytes, ...args }) })
}
