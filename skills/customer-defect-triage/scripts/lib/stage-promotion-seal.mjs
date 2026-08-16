import { chmod, lstat, mkdir, open, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { sha256 } from './sha256.mjs'
import { CANONICAL_PROMOTION_DIR } from './stage-promotion.mjs'

const fail = (code) => { throw new Error(code) }
const SEAL = 'seal.json'
const APPROVAL = 'approval.json'
const VERIFY = 'verification.json'
const CLOSURE = 'closure.json'
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const writeExclusive = (path, value) => writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o400 })
const sync = async (path) => { const handle = await open(path, 'r'); await handle.sync(); await handle.close() }

const checkedPath = (value, directory, name) => {
  if (value !== join(directory, name)) fail('PROMOTION_SEAL_PATH_MISMATCH')
  return value
}

const canonicalDirectory = (directory, allowTestDirectory) => {
  if (!allowTestDirectory && resolve(directory) !== CANONICAL_PROMOTION_DIR) fail('PATH_OUTSIDE_ALLOWED_ROOT')
}

const privateDirectory = async (path, deps) => {
  let before
  try { before = await deps.lstat(path) } catch (error) { if (error?.code !== 'ENOENT') throw error }
  if (before && (!before.isDirectory() || before.isSymbolicLink() || before.nlink < 2 || (before.mode & 0o777) !== 0o700 ||
    (typeof process.getuid === 'function' && before.uid !== process.getuid()))) fail('PROMOTION_SEAL_UNPROTECTED')
  await deps.mkdir(path, { recursive: true, mode: 0o700 })
  await deps.chmod(path, 0o700)
}

export async function sealStage1Promotion(input, overrides = {}) {
  const deps = { readText: (path) => readFile(path, 'utf8'), readJson: json, writeExclusive, sync,
    mkdir, chmod, lstat, readdir, sha256, currentHead: async () => '', ...overrides }
  canonicalDirectory(input.sealDir, overrides.allowTestDirectory === true)
  const sealFile = checkedPath(input.sealFile, input.sealDir, SEAL)
  const approvalFile = checkedPath(input.approvalFile, input.sealDir, APPROVAL)
  checkedPath(input.closureFile, input.sealDir, CLOSURE)
  checkedPath(input.verificationFile, input.sealDir, VERIFY)
  await privateDirectory(input.sealDir, deps)
  const existing = await (deps.listFiles ?? ((path) => deps.readdir(path)))(input.sealDir)
  if (JSON.stringify([...existing].sort()) !== JSON.stringify(['closure.json', 'verification.json'])) fail('PROMOTION_SEAL_CARDINALITY')
  const closureText = await deps.readText(input.closureFile)
  const verificationText = await deps.readText(input.verificationFile)
  const closure = JSON.parse(closureText)
  const verification = JSON.parse(verificationText)
  if (verification?.closureSha256 !== deps.sha256(closureText) || verification.bootstrapCommit !== closure.bootstrapCommit ||
    verification.bootstrapTree !== closure.bootstrapTree || verification.status !== 'green' || await deps.currentHead() !== closure.bootstrapCommit) fail('BOOTSTRAP_HEAD_MISMATCH')
  const approval = { schemaVersion: 'customer-defect-triage/stage-promotion-approval/v1', approvedBy: input.approvedBy,
    closureSha256: deps.sha256(closureText), verificationSha256: deps.sha256(verificationText) }
  try { await deps.writeExclusive(approvalFile, approval) } catch (error) { if (error?.code === 'EEXIST') fail('PROMOTION_APPROVAL_MISMATCH'); throw error }
  await deps.sync(approvalFile); await deps.chmod(approvalFile, 0o400)
  const approvalText = await deps.readText(approvalFile)
  const seal = { schemaVersion: 'customer-defect-triage/stage-promotion-seal/v1', closureSha256: approval.closureSha256,
    verificationSha256: approval.verificationSha256, approvalSha256: deps.sha256(approvalText), approvedBy: approval.approvedBy,
    bootstrapCommit: closure.bootstrapCommit, bootstrapTree: closure.bootstrapTree }
  try { await deps.writeExclusive(sealFile, seal) } catch (error) { if (error?.code === 'EEXIST') fail('PROMOTION_SEAL_CARDINALITY'); throw error }
  await deps.sync(sealFile); await deps.chmod(sealFile, 0o400); await deps.sync(input.sealDir); await deps.chmod(input.sealDir, 0o500)
  return Object.freeze({ sealFile, approvalFile, seal, approval })
}
