// Validated source and immutable pre-resolution snapshot I/O.
import { constants } from 'node:fs'
import { lstat, mkdir, open, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'
import {
  canonicalExecutionGateAssignments,
  executionGateAssignmentsDigest,
  executionGateAssignmentsError,
  executionGateAssignmentsIntegrityError,
  nonEmpty,
  validateExecutionGateAssignmentsDocument,
} from './executionGateAssignmentsDocument.mjs'

const SNAPSHOT_SCHEMA_VERSION = 1

const readError = (runRoot, kind, detail) => (
  runRoot
    ? executionGateAssignmentsIntegrityError(kind, detail)
    : executionGateAssignmentsError(kind, detail)
)

const isContained = (root, target) => {
  const rel = relative(root, target)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`)
}

async function realRunPaths(path, runRoot) {
  try {
    return await Promise.all([realpath(runRoot), realpath(path)])
  } catch (error) {
    throw readError(runRoot, 'run-local path is not resolvable', `${basename(path)} (${error?.code ?? 'realpath failed'})`)
  }
}

async function readRunLocalText(path, label, runRoot, openFile) {
  let handle
  try {
    handle = await openFile(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  } catch (error) {
    if (error?.code === 'ELOOP') {
      throw executionGateAssignmentsIntegrityError(`${label} is a symbolic link`, basename(path))
    }
    throw readError(runRoot, `${label} is not readable`, `${basename(path)} (${error?.code ?? 'open failed'})`)
  }
  try {
    const info = await handle.stat()
    if (!info.isFile()) {
      throw executionGateAssignmentsIntegrityError(`${label} is not readable`, `${basename(path)} is not a regular file`)
    }
    const [realRoot, realFile] = await realRunPaths(path, runRoot)
    if (!isContained(realRoot, realFile)) {
      throw executionGateAssignmentsIntegrityError(`${label} escaped the real run`, basename(path))
    }
    return await handle.readFile({ encoding: 'utf8' })
  } finally {
    await handle.close()
  }
}

export async function assertExecutionGateAssignmentsWriteContext({ runRoot, contextDir }) {
  const rootInfo = await lstat(runRoot).catch((error) => {
    throw executionGateAssignmentsIntegrityError(
      'publication run root is not accessible', `${basename(runRoot)} (${error?.code ?? 'lstat failed'})`,
    )
  })
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw executionGateAssignmentsIntegrityError('publication run root is not a real directory', basename(runRoot))
  }
  let info
  try {
    info = await lstat(contextDir)
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw executionGateAssignmentsIntegrityError(
        'publication context is not accessible', `${basename(contextDir)} (${error?.code ?? 'lstat failed'})`,
      )
    }
    try {
      await mkdir(contextDir, { mode: 0o700 })
      info = await lstat(contextDir)
    } catch (mkdirError) {
      throw executionGateAssignmentsIntegrityError(
        'publication context could not be created', `${basename(contextDir)} (${mkdirError?.code ?? 'mkdir failed'})`,
      )
    }
  }
  if (info.isSymbolicLink()) {
    throw executionGateAssignmentsIntegrityError('publication context is a symbolic link', basename(contextDir))
  }
  if (!info.isDirectory()) {
    throw executionGateAssignmentsIntegrityError('publication context is not a directory', basename(contextDir))
  }
  const [realRoot, realContext] = await realRunPaths(contextDir, runRoot)
  if (!isContained(realRoot, realContext)) {
    throw executionGateAssignmentsIntegrityError('publication context escaped the real run', basename(contextDir))
  }
}

export async function executionGateAssignmentsEntryExists(path) {
  try {
    await lstat(path)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    return true
  }
}

export async function readExecutionGateAssignmentsText(path, label, { runRoot, openFile = open } = {}) {
  if (runRoot) return readRunLocalText(path, label, runRoot, openFile)
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') throw readError(runRoot, `${label} is missing`, basename(path))
    throw readError(runRoot, `${label} is not readable`, `${basename(path)} (${error?.code ?? error?.message ?? 'read failed'})`)
  }
}

function parseNamedJson(text, path, label, runRoot) {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw readError(runRoot, `${label} has invalid JSON`, `${basename(path)} (${error.message})`)
  }
}

export async function readValidatedExecutionGateAssignments(path, label, { runRoot } = {}) {
  const text = await readExecutionGateAssignmentsText(path, label, { runRoot })
  const document = parseNamedJson(text, path, label, runRoot)
  const validation = validateExecutionGateAssignmentsDocument(document)
  if (!validation.ok) {
    throw readError(runRoot, `${label} is schema invalid`, validation.failures.join('; '))
  }
  return { document, digest: executionGateAssignmentsDigest(document) }
}

export async function validateExecutionGateAssignmentsSource(sourcePath) {
  const resolvedPath = resolve(sourcePath)
  return {
    ...(await readValidatedExecutionGateAssignments(resolvedPath, 'source')),
    sourceBasename: basename(resolvedPath),
  }
}

export async function prepareExecutionGateAssignmentsSnapshot({ sourcePath, snapshotPath }) {
  const source = await validateExecutionGateAssignmentsSource(sourcePath)
  const snapshot = {
    schema_version: SNAPSHOT_SCHEMA_VERSION,
    source_basename: source.sourceBasename,
    sha256: source.digest,
    canonical_json: canonicalExecutionGateAssignments(source.document),
  }
  await writeFile(snapshotPath, canonicalExecutionGateAssignments(snapshot), {
    encoding: 'utf8', flag: 'wx', mode: 0o600,
  })
  return { snapshotPath, digest: source.digest, sourceBasename: source.sourceBasename }
}

function validateSnapshot(snapshot, snapshotPath) {
  const canonicalText = snapshot?.canonical_json
  const document = parseNamedJson(canonicalText ?? '', snapshotPath, 'validated snapshot document')
  const validation = validateExecutionGateAssignmentsDocument(document)
  const canonical = canonicalExecutionGateAssignments(document)
  const digest = executionGateAssignmentsDigest(document)
  const basenameValid = nonEmpty(snapshot?.source_basename)
    && basename(snapshot.source_basename) === snapshot.source_basename
  if (snapshot?.schema_version !== SNAPSHOT_SCHEMA_VERSION || !validation.ok
    || canonical !== canonicalText || digest !== snapshot.sha256 || !basenameValid) {
    throw executionGateAssignmentsError('validated snapshot is invalid', basename(snapshotPath))
  }
  return { document, digest, sourceBasename: snapshot.source_basename }
}

export async function readExecutionGateAssignmentsSnapshot(snapshotPath) {
  const text = await readExecutionGateAssignmentsText(snapshotPath, 'validated snapshot')
  return validateSnapshot(parseNamedJson(text, snapshotPath, 'validated snapshot'), snapshotPath)
}
