import { execFile as execFileCallback } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { promisify } from 'node:util'

const execFile = promisify(execFileCallback)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonicalJson = value => `${JSON.stringify(value, null, 2)}\n`

const SHA = /^[0-9a-f]{64}$/
const COMMIT = /^[0-9a-f]{40}$/
const ISSUER = 'plan-quality-workspace-execution'
const failure = message => { throw new Error(`WORKSPACE_EXECUTION: ${message}`) }
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const identityOf = value => ({ campaign: value.campaign, case_id: value.case_id, lane: value.lane, trial: value.trial, attempt: value.attempt })
const unquotePorcelainPath = path => path.startsWith('"') && path.endsWith('"') ? path.slice(1, -1) : path
const isKnowledgePath = path => {
  const value = unquotePorcelainPath(path)
  return value === 'knowledge' || value.startsWith('knowledge/')
}
const isParityMapShardPath = path => /^skills\/qa-plan-orchestrator\/references\/parity-map\/[^/]+\.json$/.test(unquotePorcelainPath(path))
const isAllowedDirtyPath = path => isKnowledgePath(path) || isParityMapShardPath(path)
const porcelainPaths = line => {
  const payload = line.slice(3)
  return line.startsWith('R') && payload.includes(' -> ') ? payload.split(' -> ') : [payload]
}
const dirtyOutsideAllowed = porcelain => porcelain.split('\n').filter(Boolean).some(line => !porcelainPaths(line).every(isAllowedDirtyPath))

export const workspaceExecutionReceiptPath = qpoRunDir => join(qpoRunDir, 'workspace-execution-receipt.json')

const filesBelow = async ({ root, readdir }) => {
  const walk = async path => (await Promise.all((await readdir(path, { withFileTypes: true })).map(async entry => {
    if (entry.name === '.git') return []
    return entry.isDirectory() ? walk(join(path, entry.name)) : [join(path, entry.name)]
  }))).flat()
  return walk(root)
}

export const hashWorkspaceTree = async ({ root, readdir, readFile }) => {
  if (typeof root !== 'string' || ![readdir, readFile].every(fn => typeof fn === 'function')) failure('workspace tree hash requires a root and filesystem')
  const hash = createHash('sha256')
  for (const path of (await filesBelow({ root, readdir })).toSorted()) {
    const bytes = await readFile(path).catch(error => error?.code === 'EISDIR' ? null : Promise.reject(error))
    if (!bytes) continue
    hash.update(relative(root, path)).update('\0').update(bytes).update('\0')
  }
  return hash.digest('hex')
}

export const inspectWorkspaceExecution = async ({ git, realpath, hashTree, workspacePath }) => {
  if (![git, realpath, hashTree].every(fn => typeof fn === 'function') || typeof workspacePath !== 'string') failure('git, realpath, tree digest, and workspace path are required')
  try {
    const workspace_path = await realpath(workspacePath)
    const workspace_head = String((await git(['-C', workspacePath, 'rev-parse', 'HEAD'])).stdout ?? '').trim()
    if (!COMMIT.test(workspace_head)) failure('workspace HEAD is not a 40-hex commit')
    const dirty = String((await git(['-C', workspacePath, 'status', '--porcelain', '--untracked-files=no'])).stdout ?? '')
    if (dirtyOutsideAllowed(dirty)) failure('workspace is dirty')
    const tree_digest = await hashTree(workspace_path)
    if (!SHA.test(tree_digest)) failure('workspace tree digest is invalid')
    return Object.freeze({ workspace_head, workspace_path, tree_digest })
  } catch (error) {
    if (String(error?.message ?? '').startsWith('WORKSPACE_EXECUTION:')) throw error
    failure(error?.message ?? 'workspace inspect failed')
  }
}

export const validateWorkspaceExecutionReceipt = (receipt, { identity } = {}) => Boolean(
  receipt?.schema_version === 1
  && receipt?.issuer === ISSUER
  && receipt?.no_replace === true
  && same(receipt?.identity, identity ?? receipt?.identity)
  && COMMIT.test(receipt?.qpo_commit ?? '')
  && COMMIT.test(receipt?.workspace_head ?? '')
  && receipt.workspace_head === receipt.qpo_commit
  && SHA.test(receipt?.tree_digest ?? '')
  && typeof receipt?.workspace_path === 'string'
  && receipt.workspace_path.length > 0,
)

export const createWorkspaceExecutionReceipt = ({ identity, lane, inspection } = {}) => {
  if (!same(identity, identity) || !COMMIT.test(lane?.qpo_commit ?? '')) failure('identity and locked QPO commit are required')
  if (inspection?.workspace_head !== lane.qpo_commit) failure('workspace HEAD does not match locked QPO commit')
  if (!COMMIT.test(inspection?.workspace_head ?? '') || !SHA.test(inspection?.tree_digest ?? '') || typeof inspection?.workspace_path !== 'string') {
    failure('workspace inspection is incomplete')
  }
  const receipt = Object.freeze({
    schema_version: 1,
    issuer: ISSUER,
    identity: Object.freeze(identityOf(identity)),
    qpo_commit: lane.qpo_commit,
    workspace_head: inspection.workspace_head,
    workspace_path: inspection.workspace_path,
    tree_digest: inspection.tree_digest,
    no_replace: true,
  })
  if (!validateWorkspaceExecutionReceipt(receipt, { identity })) failure('workspace execution receipt is invalid')
  return receipt
}

const parseJson = bytes => {
  try { return JSON.parse(bytes) } catch { return undefined }
}

export const reusableExistingReceipt = (existing, { identity, lane, inspection } = {}) =>
  validateWorkspaceExecutionReceipt(existing, { identity })
  && existing.qpo_commit === lane?.qpo_commit
  && existing.workspace_head === inspection?.workspace_head
  && existing.workspace_path === inspection?.workspace_path

const existingReceiptBytes = (readBytes, destination) =>
  readBytes(destination).then(value => value, error => error?.code === 'ENOENT' ? null : Promise.reject(error))

const receiptToPublish = ({ existingBytes, identity, lane, inspection, destination, canonicalJson }) => {
  if (existingBytes == null) {
    const receipt = createWorkspaceExecutionReceipt({ identity, lane, inspection })
    return { receipt, expectedBytes: Buffer.from(canonicalJson(receipt)) }
  }
  const existing = parseJson(existingBytes)
  if (!reusableExistingReceipt(existing, { identity, lane, inspection })) failure(`permanent drift at ${destination}`)
  return { receipt: existing, expectedBytes: Buffer.from(existingBytes) }
}

export const publishWorkspaceExecutionReceipt = async ({
  identity, lane, workspace, qpoRunDir, inspect, publish, hashBytes, canonicalJson, readFile: readBytes = readFile,
} = {}) => {
  if (![inspect, publish, hashBytes, canonicalJson].every(fn => typeof fn === 'function')) failure('inspect, publish, digest, and canonical JSON boundaries are required')
  const workspacePath = workspace?.workspacePath
  if (typeof workspacePath !== 'string' || typeof qpoRunDir !== 'string') failure('workspace and QPO run directory are required')
  const inspection = await inspect({ workspacePath, identity, lane })
  if (inspection?.workspace_head !== lane?.qpo_commit) failure('workspace HEAD does not match locked QPO commit')
  const destination = workspaceExecutionReceiptPath(qpoRunDir)
  const { receipt, expectedBytes } = receiptToPublish({
    existingBytes: await existingReceiptBytes(readBytes, destination),
    identity, lane, inspection, destination, canonicalJson,
  })
  const digest = hashBytes(expectedBytes)
  await publish({
    destination,
    expectedBytes,
    receipt: { destination, destination_digest: digest, identity, no_replace: true },
  })
  return Object.freeze({ path: destination, digest, identity, receipt })
}

export const workspaceExecutionCoordinate = async ({ qpoRunDir, identity, hashFile } = {}) => {
  if (typeof qpoRunDir !== 'string' || typeof hashFile !== 'function') failure('QPO run directory and digest boundary are required')
  const path = workspaceExecutionReceiptPath(qpoRunDir)
  return Object.freeze({ path, digest: await hashFile(path), identity })
}

const publishNoReplace = async ({ destination, expectedBytes }) => {
  const current = await readFile(destination).then(value => ({ exists: true, value }), error => error?.code === 'ENOENT' ? { exists: false } : Promise.reject(error))
  if (current.exists) {
    if (Buffer.from(current.value).equals(Buffer.from(expectedBytes))) return { reused: true }
    failure(`permanent drift at ${destination}`)
  }
  await mkdir(dirname(destination), { recursive: true })
  try {
    await writeFile(destination, expectedBytes, { flag: 'wx' })
    return { reused: false }
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const existing = await readFile(destination)
    if (!Buffer.from(existing).equals(Buffer.from(expectedBytes))) failure(`permanent drift at ${destination}`)
    return { reused: true }
  }
}

export const createWorkspaceExecutionPublisher = ({ git, fs, publish, hashBytes, canonicalJson, inspect }) => {
  const defaultInspect = ({ workspacePath }) => inspectWorkspaceExecution({
    git,
    realpath: fs.realpath,
    hashTree: root => hashWorkspaceTree({ root, readdir: fs.readdir, readFile: fs.readFile }),
    workspacePath,
  })
  return Object.freeze({
    publish: args => publishWorkspaceExecutionReceipt({
      ...args,
      inspect: inspect ?? defaultInspect,
      publish,
      hashBytes,
      canonicalJson,
      readFile: fs?.readFile,
    }),
  })
}

export const publishProductionWorkspaceExecutionReceipt = createWorkspaceExecutionPublisher({
  git: async args => execFile('git', args),
  fs: { readFile, writeFile, mkdir, readdir, realpath },
  publish: publishNoReplace,
  hashBytes: sha,
  canonicalJson,
}).publish
