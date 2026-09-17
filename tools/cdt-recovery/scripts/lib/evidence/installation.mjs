import { createHash } from 'node:crypto'
import { isAbsolute, posix, resolve } from 'node:path'

const HASH = /^[a-f0-9]{64}$/; const COMMIT = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const MODES = new Set(['100644', '100755', '120000'])
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.trim() === value && value.length > 0
const list = value => Array.isArray(value) ? value : []
const safePath = value => text(value) && !posix.isAbsolute(value) && !value.includes('\\')
  && !value.split('/').includes('..') && posix.normalize(value) === value
const within = (path, root) => path === root || (root.endsWith('/') && path.startsWith(root))
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const stable = value => Array.isArray(value) ? value.map(stable) : isObject(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
const digest = value => createHash('sha256').update(value).digest('hex')
const byteDigest = value => value === null || value === undefined ? null : digest(value)
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'personal-installation', expected, actual })
const add = (valid, code, expected, actual) => valid ? [] : [issue(code, expected, actual)]

export const validatePersonalRepositoryDeclaration = value => {
  const valid = isObject(value) && text(value.rootIdentity) && text(value.stageBranch) && text(value.integration)
    && value.stageBranch !== value.integration && COMMIT.test(value.baseCommit ?? '') && isAbsolute(value.installedRoot ?? '')
    && list(value.ownedPaths).length > 0 && value.ownedPaths.every(safePath)
  return { valid, issues: add(valid, 'INVALID_PERSONAL_REPOSITORY', 'reviewed personal repository declaration', value) }
}

const artifactResult = (artifact, readArtifact) => {
  if (!isObject(artifact) || !safePath(artifact.path) || !HASH.test(artifact.sha256 ?? '')) {
    return { bytes: null, issues: [issue('INVALID_INSTALLATION_ARTIFACT', 'safe path and SHA-256', artifact)] }
  }
  let bytes
  try { bytes = readArtifact(artifact.path) } catch { bytes = null }
  const actual = bytes === null || bytes === undefined ? null : digest(bytes)
  return { bytes, issues: add(actual === artifact.sha256, 'INSTALLATION_ARTIFACT_MISMATCH', artifact.sha256, actual) }
}
const parseJson = (artifact, readArtifact, code) => {
  const result = artifactResult(artifact, readArtifact)
  if (result.issues.length > 0) return { value: null, issues: result.issues }
  try { return { value: JSON.parse(Buffer.from(result.bytes).toString('utf8')), issues: [] } }
  catch { return { value: null, issues: [issue(code, 'valid JSON artifact', artifact)] } }
}
const safeRead = async (reader, input) => {
  try { return typeof reader === 'function' ? await reader(input) : null } catch { return null }
}

const sourceShapeIssues = (source, declaration) => {
  const expected = { rootIdentity: declaration?.rootIdentity, stageBranch: declaration?.stageBranch,
    integration: declaration?.integration, baseCommit: declaration?.baseCommit }
  const actual = isObject(source) ? Object.fromEntries(Object.keys(expected).map(key => [key, source[key]])) : source
  return [...add(same(actual, expected), 'PERSONAL_SOURCE_MISMATCH', expected, actual),
    ...add(COMMIT.test(source?.candidateCommit ?? '') && COMMIT.test(source?.candidateTree ?? ''),
      'INVALID_PERSONAL_CANDIDATE', 'candidate commit and tree identities', source)]
}
const fileShapeIssues = (row, installed, declaration) => {
  const expectedPath = safePath(row?.relativePath) ? resolve(declaration.installedRoot, row.relativePath) : null
  const valid = isObject(row) && safePath(row.relativePath) && HASH.test(row.sourceSha256 ?? '')
    && HASH.test(row.installedSha256 ?? '') && row.installedPath === expectedPath && installed.root === declaration.installedRoot
    && Object.hasOwn(row, 'symlinkTarget') && (row.symlinkTarget === null || isAbsolute(row.symlinkTarget))
    && declaration.ownedPaths.some(owner => within(row.relativePath, owner))
  return add(valid, 'INVALID_INSTALLED_FILE', 'owned exact installed file identity', row)
}
const readFileIssues = async (row, declaration, source, readers, expectedMode, v2) => {
  const [candidate, installed] = await Promise.all([
    safeRead(readers?.readCandidateBytes, { declaration, source, path: row.relativePath }),
    safeRead(readers?.readInstalledEntry, { declaration, source, path: row.installedPath }),
  ])
  if (candidate === null || installed === null) return [issue('INSTALLATION_READ_UNAVAILABLE', 'candidate and installed file reads', row.relativePath)]
  const expectedType = row.symlinkTarget === null ? 'file' : 'symlink'
  const candidateDigest = byteDigest(candidate); const installedDigest = byteDigest(installed.bytes)
  return [...add(candidateDigest === row.sourceSha256, 'PERSONAL_CANDIDATE_BYTES_MISMATCH', row.sourceSha256, candidateDigest),
    ...add(installedDigest === row.installedSha256, 'INSTALLED_BYTES_MISMATCH', row.installedSha256, installedDigest),
    ...add(installed.type === expectedType && installed.symlinkTarget === row.symlinkTarget,
      'INSTALLED_SYMLINK_MISMATCH', { type: expectedType, target: row.symlinkTarget }, installed),
    ...(v2 ? add(installed.mode === expectedMode, 'INSTALLED_MODE_MISMATCH', expectedMode, installed.mode) : [])]
}
const comparePath = (left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right))
const canonicalEntries = rows => [...rows].map(row => ({ mode: row?.mode, blob: row?.blob, path: row?.path }))
  .sort((left, right) => comparePath(left.path, right.path))
const ownedTreeIssues = (tree, files, declaration) => {
  if (!isObject(tree) || !Array.isArray(tree.recorded) || !Array.isArray(tree.current)) {
    return [issue('INSTALLATION_READ_UNAVAILABLE', 'recorded and current owned-tree entries', tree)]
  }
  const recorded = canonicalEntries(tree.recorded); const current = canonicalEntries(tree.current)
  const validRows = [...recorded, ...current].every(row => safePath(row.path) && MODES.has(row.mode)
    && COMMIT.test(row.blob ?? '') && declaration.ownedPaths.some(root => within(row.path, root)))
  const filePaths = [...files.map(row => row.relativePath)].sort(comparePath); const currentPaths = current.map(row => row.path)
  return [
    ...add(validRows && same(recorded, current), 'PERSONAL_OWNED_TREE_MISMATCH', recorded, current),
    ...add(same(filePaths, currentPaths), 'PERSONAL_INSTALLATION_FILE_SET_MISMATCH', currentPaths, filePaths),
  ]
}
const manifestIssues = (installed, readArtifact) => {
  const parsed = parseJson(installed?.manifestArtifact, readArtifact, 'INVALID_INSTALLATION_MANIFEST')
  const valid = parsed.value?.schema === 'cdt-personal-installation-manifest/v1' && same(parsed.value.files, installed?.files)
  return [...parsed.issues, ...add(valid, 'INSTALLATION_MANIFEST_MISMATCH', installed?.files, parsed.value?.files)]
}
const untrackedValid = value => value?.schema === 'cdt-rollback-untracked-manifest/v1'
  && Array.isArray(value.entries) && value.entries.every(row => isObject(row) && safePath(row.path)
    && ['file', 'symlink'].includes(row.type) && HASH.test(row.sha256 ?? '')
    && (row.type === 'file' ? row.symlinkTarget === null : text(row.symlinkTarget)))
const backupShape = rows => rows.length === 2 && new Set(rows.map(row => row?.kind)).size === 2
  && rows.every(row => ['bundle', 'archive'].includes(row?.kind))
const backupIssues = async (rollback, untracked, declaration, readArtifact, readers) => {
  const rows = list(rollback?.backupArtifacts)
  const outcomes = await Promise.all(rows.map(async artifact => ({ artifact,
    bytes: artifactResult(artifact, readArtifact), inspected: await safeRead(readers?.inspectBackupArtifact, { artifact, rollback, untracked, declaration }) })))
  return [...add(backupShape(rows), 'INVALID_ROLLBACK_BACKUP', 'one verified bundle and archive', rows),
    ...outcomes.flatMap(({ artifact, bytes, inspected }) => [...bytes.issues,
      ...add(inspected?.valid === true && inspected.kind === artifact.kind
        && (artifact.kind !== 'bundle' || inspected.headIncluded === true)
        && (artifact.kind !== 'archive' || same(inspected.entries, untracked?.entries)),
      'INVALID_ROLLBACK_BACKUP', 'independently inspected backup', inspected)])]
}
const rollbackIssues = async (rollback, declaration, readArtifact, readers) => {
  const untracked = parseJson(rollback?.untrackedManifest, readArtifact, 'INVALID_UNTRACKED_MANIFEST')
  const proof = parseJson(rollback?.restorationProof, readArtifact, 'INVALID_RESTORATION_PROOF')
  const expectedProof = { schema: 'cdt-personal-restoration-proof/v1', status: 'verified', branch: rollback?.branch,
    head: rollback?.head, untrackedManifestSha256: rollback?.untrackedManifest?.sha256,
    backupArtifacts: rollback?.backupArtifacts }
  return [...add(isObject(rollback) && text(rollback.branch) && COMMIT.test(rollback.head ?? ''),
    'INVALID_ROLLBACK_PROOF', 'rollback branch and HEAD', rollback), ...untracked.issues,
  ...add(untrackedValid(untracked.value), 'INVALID_UNTRACKED_MANIFEST', 'typed path/hash entries', untracked.value),
  ...await backupIssues(rollback, untracked.value, declaration, readArtifact, readers), ...proof.issues,
  ...add(rollback?.restorationProof?.status === 'verified' && same(proof.value, expectedProof),
    'RESTORATION_PROOF_MISMATCH', expectedProof, proof.value)]
}

export const validatePersonalInstallationReceipt = async ({ declaration, receipt, readArtifact, readers }) => {
  const declared = validatePersonalRepositoryDeclaration(declaration)
  const schemas = ['cdt-personal-installation-receipt/v1', 'cdt-personal-installation-receipt/v2']
  if (!isObject(receipt) || !schemas.includes(receipt.schema)) return { valid: false, digest: null,
    issues: [...declared.issues, issue('INVALID_PERSONAL_INSTALLATION_RECEIPT', schemas, receipt)] }
  const files = list(receipt.installed?.files); const state = await safeRead(readers?.readCandidateState, { declaration, source: receipt.source })
  const v2 = receipt.schema === 'cdt-personal-installation-receipt/v2'
  const stateIssues = state === null ? [issue('INSTALLATION_READ_UNAVAILABLE', 'candidate Git HEAD and tree', null)]
    : v2 ? add(COMMIT.test(state.head ?? '') && COMMIT.test(state.tree ?? ''),
      'INVALID_PERSONAL_CANDIDATE', 'observed current candidate commit and tree', state)
      : add(state.head === receipt.source?.candidateCommit && state.tree === receipt.source?.candidateTree,
      'PERSONAL_CANDIDATE_GIT_MISMATCH', { head: receipt.source?.candidateCommit, tree: receipt.source?.candidateTree }, state)
  const observedSource = v2 && stateIssues.length === 0
    ? { ...receipt.source, candidateCommit: state.head, candidateTree: state.tree } : receipt.source
  const ownedTree = v2 ? await safeRead(readers?.readCandidateOwnedEntries, { declaration, source: receipt.source }) : null
  const treeIssues = v2 ? ownedTreeIssues(ownedTree, files, declaration) : []
  const currentEntries = new Map(canonicalEntries(ownedTree?.current ?? []).map(row => [row.path, row]))
  const fileIssues = await Promise.all(files.map(async row => [...fileShapeIssues(row, receipt.installed, declaration),
    ...await readFileIssues(row, declaration, observedSource, readers,
      currentEntries.get(row.relativePath)?.mode, v2)]))
  const issues = [...declared.issues, ...sourceShapeIssues(receipt.source, declaration), ...stateIssues,
    ...treeIssues,
    ...add(files.length > 0, 'INVALID_INSTALLED_FILE', 'non-empty installed file manifest', files),
    ...manifestIssues(receipt.installed, readArtifact), ...fileIssues.flat(),
    ...await rollbackIssues(receipt.rollback, declaration, readArtifact, readers)]
  return { valid: issues.length === 0, digest: issues.length === 0 ? digest(JSON.stringify(stable(receipt))) : null, issues }
}
