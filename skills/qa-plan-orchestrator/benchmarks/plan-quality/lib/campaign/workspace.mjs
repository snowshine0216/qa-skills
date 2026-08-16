import { dirname, join, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'

const EXCLUDED_PATHS = Object.freeze([
  '!/knowledge/',
  '!/skills/qa-plan-orchestrator/benchmarks/plan-quality/',
  '!/skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/candidates/',
  '!/docs/superpowers/specs/',
  '!/docs/handoffs/',
])
const PROHIBITED_KNOWLEDGE_SEGMENTS = new Set(['candidates', 'defects', 'evaluator', 'evaluators', 'answer', 'answers', 'answer-sets'])
const failure = message => { throw new Error(`GENERATOR_WORKSPACE: ${message}`) }
const isSymlink = stat => stat?.isSymbolicLink?.() === true
const isDirectory = stat => stat?.isDirectory?.() === true
const isSafeSegment = value => typeof value === 'string' && value.length > 0 && value !== '.' && value !== '..' && !value.includes('/') && !value.includes('\\')
const isCommitObjectId = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)

const validateIdentity = identity => {
  if (!identity || !isSafeSegment(identity.case_id) || !isSafeSegment(identity.lane) || !Number.isInteger(identity.trial) || identity.trial < 1 || !Number.isInteger(identity.attempt) || identity.attempt < 1) failure('a complete segment-safe case/lane/trial/attempt identity is required')
  return Object.freeze({ ...identity })
}

const attemptPath = (root, identity, kind) => join(root, kind, identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
const archivePath = (root, identity) => `${attemptPath(root, identity, 'knowledge-diffs')}.patch`
const sourceIsProhibited = sourcePath => resolve(sourcePath).split(sep).some(segment => PROHIBITED_KNOWLEDGE_SEGMENTS.has(segment.toLowerCase()))
const isWithin = (path, root) => path === root || path.startsWith(`${root}${sep}`)
const assertNotSymlink = async ({ lstat }, path) => { if (isSymlink(await lstat(path))) failure(`symlinked path is forbidden: ${path}`) }

export const createNoFollowWalker = ({ readdir, lstat }) => async root => {
  const walk = async path => {
    const stat = await lstat(path)
    if (isSymlink(stat) || !isDirectory(stat)) return [path]
    const entries = await readdir(path, { withFileTypes: true })
    const children = await Promise.all(entries.map(entry => walk(join(path, entry.name))))
    return [path, ...children.flat()]
  }
  return walk(root)
}

const assertTreeHasNoSymlinks = async ({ lstat, walkNoFollow }, root) => {
  if (typeof walkNoFollow !== 'function') failure('a concrete no-follow walker is required')
  for (const path of await walkNoFollow(root)) await assertNotSymlink({ lstat }, path)
}

const sparseCheckoutCommands = (repoPath, workspacePath, commit) => [
  ['-C', repoPath, 'worktree', 'add', '--detach', '--no-checkout', workspacePath, commit],
  ['-C', workspacePath, 'sparse-checkout', 'init', '--no-cone'],
  ['-C', workspacePath, 'sparse-checkout', 'set', '--no-cone', '/*', ...EXCLUDED_PATHS],
  ['-C', workspacePath, 'checkout', '--detach', commit],
]

const runCommands = async (runGit, commands) => { for (const command of commands) await runGit(command) }

const validDigest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const validateSnapshotShape = ({ sourcePath, frozenInputRoot, digest, provenanceId, case_id: caseId, kind }) => {
  if (kind !== 'generator-knowledge' || typeof sourcePath !== 'string' || !sourcePath || typeof frozenInputRoot !== 'string' || !frozenInputRoot || !validDigest(digest) || !isSafeSegment(provenanceId) || !isSafeSegment(caseId)) failure('a validated immutable generator-knowledge snapshot is required')
  if (sourceIsProhibited(sourcePath)) failure('prohibited answer, candidate, defect, or evaluator knowledge source')
  return Object.freeze({ sourcePath, frozenInputRoot, digest, provenanceId, caseId })
}

const verifySnapshotAt = async ({ verifyKnowledgeSnapshot }, normalized, canonicalRoot, sourceRoot = canonicalRoot) => {
  const receipt = await verifyKnowledgeSnapshot({ canonicalRoot, sourceRoot, digest: normalized.digest, provenanceId: normalized.provenanceId, case_id: normalized.caseId })
  if (receipt?.immutable !== true || receipt.canonicalRoot !== canonicalRoot || receipt.digest !== normalized.digest || receipt.provenanceId !== normalized.provenanceId || receipt.case_id !== normalized.caseId) failure('knowledge snapshot immutable provenance or digest verification failed')
}

const validateSnapshot = async ({ realpath, verifyKnowledgeSnapshot }, snapshot, identity) => {
  const normalized = validateSnapshotShape(snapshot)
  if (normalized.caseId !== identity.case_id) failure('knowledge snapshot provenance does not match case identity')
  const sourcePath = await realpath(normalized.sourcePath)
  const frozenInputRoot = await realpath(normalized.frozenInputRoot)
  if (sourcePath !== frozenInputRoot) failure('knowledge source must be the canonical frozen-input knowledge root')
  await verifySnapshotAt({ verifyKnowledgeSnapshot }, normalized, frozenInputRoot)
  return Object.freeze({ sourcePath, normalized })
}

const validateCommit = async ({ resolveCommit }, repoPath, qpoCommit) => {
  if (!isCommitObjectId(qpoCommit)) failure('QPO commit must be an exact immutable commit object ID')
  const resolved = await resolveCommit(repoPath, qpoCommit)
  if (!isCommitObjectId(resolved) || resolved !== qpoCommit) failure('QPO commit resolution did not preserve the locked commit object')
  return resolved
}

const digestBytes = bytes => createHash('sha256').update(bytes).digest('hex')
const validDiffReceipt = (receipt, { destination, digest, identity }) => receipt?.destination === destination && receipt?.source_digest === digest && receipt?.destination_digest === digest
  && receipt?.created === true && receipt?.no_replace === true && ['case_id', 'lane', 'trial', 'attempt'].every(key => receipt?.identity?.[key] === identity[key])

const createDisposer = ({ repoPath, workspacePath, knowledgePath, baselinePath, outputRoot, identity }) => async ({ createKnowledgeDiff, archiveDiffNoReplace, hashFile, runGit, ensureDirectory, verifyBindingArchive }, ignoredArchivePath) => {
  if (ignoredArchivePath !== undefined) failure('knowledge archive destination is derived from the complete attempt identity')
  if (![createKnowledgeDiff, archiveDiffNoReplace, hashFile, runGit, ensureDirectory].every(value => typeof value === 'function')) failure('knowledge diff and archive receipt boundaries are required')
  const destination = archivePath(outputRoot, identity)
  await ensureDirectory(dirname(destination))
  const bytes = await createKnowledgeDiff({ beforeRoot: baselinePath, afterRoot: knowledgePath, identity })
  if (!(bytes instanceof Uint8Array)) failure('knowledge diff must be real bytes')
  const digest = digestBytes(bytes)
  const receipt = await archiveDiffNoReplace({ source: knowledgePath, destination, bytes, digest, identity })
  if (!validDiffReceipt(receipt, { destination, digest, identity }) || await hashFile(destination) !== digest) failure('knowledge diff receipt or digest verification failed')
  if (verifyBindingArchive && !await verifyBindingArchive({ identity, destination, digest, receipt })) failure('binding archive verification is required before disposal')
  await runGit(['-C', repoPath, 'worktree', 'remove', '--force', workspacePath])
  return Object.freeze({ destination, digest, receipt })
}

export const createGeneratorWorkspace = async ({ runGit, resolveCommit, cloneDirectoryNoReplace, lstat, walkNoFollow, exists, ensureDirectory, realpath, verifyKnowledgeSnapshot, firewall }, { repoPath, qpoCommit, outputRoot, identity, knowledgeSnapshot }) => {
  const normalizedIdentity = validateIdentity(identity)
  const root = resolve(outputRoot)
  const workspacePath = attemptPath(root, normalizedIdentity, 'workspaces')
  const knowledgePath = join(workspacePath, 'knowledge')
  const { sourcePath, normalized } = await validateSnapshot({ realpath, verifyKnowledgeSnapshot }, knowledgeSnapshot, normalizedIdentity)
  if (typeof repoPath !== 'string') failure('invalid repository or knowledge source')
  const commit = await validateCommit({ resolveCommit }, repoPath, qpoCommit)
  await ensureDirectory(root)
  const canonicalOutputRoot = await realpath(root)
  const frozenInputArea = join(canonicalOutputRoot, 'frozen-inputs')
  const approvedKnowledgeRoot = join(canonicalOutputRoot, 'trials', normalizedIdentity.case_id, normalizedIdentity.lane, `trial-${normalizedIdentity.trial}`, `attempt-${normalizedIdentity.attempt}`, 'approved-inputs', 'knowledge')
  if (isWithin(sourcePath, canonicalOutputRoot) && !isWithin(sourcePath, frozenInputArea) && sourcePath !== approvedKnowledgeRoot) failure('knowledge source cannot originate from campaign attempts or archives')
  if (await exists(workspacePath)) failure(`workspace already exists and cannot be reused: ${workspacePath}`)
  await assertTreeHasNoSymlinks({ lstat, walkNoFollow }, sourcePath)
  await ensureDirectory(dirname(workspacePath))
  await runCommands(runGit, sparseCheckoutCommands(repoPath, workspacePath, commit))
  await firewall.assertGeneratorSealed({ generatorRoot: workspacePath, identity: normalizedIdentity })
  await cloneDirectoryNoReplace(sourcePath, knowledgePath)
  await assertTreeHasNoSymlinks({ lstat, walkNoFollow }, knowledgePath)
  await verifySnapshotAt({ verifyKnowledgeSnapshot }, normalized, knowledgePath, sourcePath)
  return Object.freeze({ identity: normalizedIdentity, workspacePath, knowledgePath, dispose: createDisposer({ repoPath, workspacePath, knowledgePath, baselinePath: sourcePath, outputRoot: root, identity: normalizedIdentity }) })
}

export const generatorSparseExclusions = () => EXCLUDED_PATHS
