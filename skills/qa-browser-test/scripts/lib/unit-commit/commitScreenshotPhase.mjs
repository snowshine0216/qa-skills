import { constants } from 'node:fs'
import { lstat, mkdir, open, readFile, readdir, writeFile } from 'node:fs/promises'
import { basename, join, relative, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { copyStagedScreenshots, screenshotHopPaths } from './screenshotHop.mjs'
import { auditScreenshots } from './screenshotAuditor.mjs'
import { attemptDir, isAttemptResultPath } from './unitContainer.mjs'
import { canonicalResultSha256 } from './currentGenerationFence.mjs'

const MAX_SCREENSHOTS = 12
const MAX_FILE_BYTES = 16 * 1024 * 1024
const MAX_TOTAL_BYTES = 64 * 1024 * 1024
const MANIFEST_NAME = 'manifest.json'
const failure = (detail) => Object.assign(new Error(`BEHAVIORAL_EVIDENCE_INVALID: ${detail}`), {
  code: 'BEHAVIORAL_EVIDENCE_INVALID',
})
const pinRoot = (input) => join(attemptDir(input.runDir, input.kind, input.unitId, input.generation),
  'behavioral_screenshot_pins')
const sameFile = (left, right) => ['dev', 'ino', 'size', 'mtimeMs']
  .every((field) => left[field] === right[field])

async function assertSafePinAncestors(runDir, root) {
  let current = runDir
  for (const part of relative(runDir, root).split(sep).filter(Boolean)) {
    current = join(current, part)
    let entry
    try {
      entry = await lstat(current)
    } catch (error) {
      if (error.code === 'ENOENT') return
      throw failure(`cannot inspect screenshot pin path: ${error.message}`)
    }
    if (entry.isSymbolicLink()) throw failure('screenshot pin path contains a symbolic link')
  }
}

async function pinDirectoryEntries(root) {
  try {
    const entry = await lstat(root)
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw failure('screenshot pin root is unsafe')
    return readdir(root)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function readManifest(path) {
  try {
    const entry = await lstat(path)
    if (!entry.isFile() || entry.isSymbolicLink()) throw failure('screenshot pin manifest is unsafe')
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw failure(`screenshot pin manifest is unreadable: ${error.message}`)
  }
}

async function stableScreenshotBytes(entry) {
  const handle = await open(entry.sourcePath, constants.O_RDONLY | constants.O_NOFOLLOW)
    .catch((error) => { throw failure(`cannot open current staged screenshot: ${error.message}`) })
  try {
    const before = await handle.stat()
    if (!before.isFile() || before.size > MAX_FILE_BYTES || !sameFile(before, entry.sourceStat)) {
      throw failure(`staged screenshot changed before pinning: ${entry.ref}`)
    }
    const bytes = await handle.readFile()
    const after = await handle.stat()
    if (!sameFile(before, after) || bytes.length !== before.size) {
      throw failure(`staged screenshot changed while pinning: ${entry.ref}`)
    }
    return bytes
  } finally {
    await handle.close()
  }
}

function manifestIdentity(input, refs) {
  return {
    schema_version: 'qbt-behavioral-screenshot-pin/v1', run_id: input.runId,
    unit_kind: input.kind, unit_id: input.unitId, generation: input.generation,
    admitted_result_sha256: input.admittedResultSha256,
    refs: refs.map((ref) => ({ ref, basename: basename(ref) })),
  }
}

function assertManifestIdentity(manifest, identity) {
  const actual = { ...manifest, screenshots: undefined }
  const expected = { ...identity, refs: undefined, screenshots: undefined }
  const refs = manifest?.screenshots?.map(({ ref, basename: name }) => ({ ref, basename: name }))
  if (canonicalLeanJson(actual) !== canonicalLeanJson(expected)
      || canonicalLeanJson(refs) !== canonicalLeanJson(identity.refs)) {
    throw failure('immutable screenshot pin manifest conflicts with this admission')
  }
}

async function validatePins(root, manifest) {
  const screenshots = manifest.screenshots ?? []
  if (screenshots.length > MAX_SCREENSHOTS) throw failure('too many cited screenshots')
  const rootEntry = await lstat(root)
  if (!rootEntry.isDirectory() || rootEntry.isSymbolicLink()) throw failure('screenshot pin root is unsafe')
  const names = screenshots.map((entry) => entry.basename)
  const stored = (await readdir(root)).sort()
  if (canonicalLeanJson(stored) !== canonicalLeanJson([...names, MANIFEST_NAME].sort())) {
    throw failure('screenshot pin directory does not match its manifest')
  }
  let total = 0
  const entries = []
  for (const entry of screenshots) {
    const sourcePath = join(root, entry.basename)
    const sourceEntry = await lstat(sourcePath)
    if (!sourceEntry.isFile() || sourceEntry.isSymbolicLink()) throw failure(`screenshot pin is unsafe: ${entry.ref}`)
    const handle = await open(sourcePath, constants.O_RDONLY | constants.O_NOFOLLOW)
    let before; let bytes; let after
    try {
      before = await handle.stat(); bytes = await handle.readFile(); after = await handle.stat()
    } finally {
      await handle.close()
    }
    total += bytes.length
    if (!sameFile(sourceEntry, before) || !sameFile(before, after)
        || bytes.length !== entry.size || bytes.length > MAX_FILE_BYTES
        || sha256Bytes(bytes) !== entry.sha256 || total > MAX_TOTAL_BYTES) {
      throw failure(`screenshot pin bytes conflict: ${entry.ref}`)
    }
    entries.push(Object.freeze({ ...entry, sourcePath }))
  }
  return Object.freeze(entries)
}

async function createPins(input, root, identity) {
  const existing = await pinDirectoryEntries(root)
  if (existing.length > 0) throw failure('partial screenshot pins lack a complete manifest')
  await assertSafePinAncestors(input.runDir, root)
  await mkdir(root, { recursive: true })
  await assertSafePinAncestors(input.runDir, root)
  const sources = await input.loadEntries().catch((error) => {
    if (error.code === 'BEHAVIORAL_EVIDENCE_INVALID') throw error
    throw failure(error.message)
  })
  const byRef = new Map(sources.map((entry) => [entry.ref, entry]))
  let total = 0
  const screenshots = []
  for (const { ref, basename: name } of identity.refs) {
    const source = byRef.get(ref)
    if (!source || basename(source.sourcePath) !== name) throw failure(`missing current staged screenshot: ${ref}`)
    const bytes = await stableScreenshotBytes(source)
    total += bytes.length
    if (total > MAX_TOTAL_BYTES) throw failure('cited screenshots exceed aggregate byte limit')
    const pinned = { ref, basename: name, sha256: sha256Bytes(bytes), size: bytes.length }
    await writeFile(join(root, name), bytes, { flag: 'wx' })
    screenshots.push(pinned)
  }
  const manifest = { ...identity, refs: undefined, screenshots }
  await writeFile(join(root, MANIFEST_NAME), canonicalLeanJson(manifest), { flag: 'wx' })
  return manifest
}

export async function prepareBehavioralScreenshotPins(input) {
  const refs = [...input.screenshotRefs].sort()
  if (refs.length === 0) return null
  if (refs.length > MAX_SCREENSHOTS) throw failure('too many cited screenshots')
  const root = pinRoot(input)
  await assertSafePinAncestors(input.runDir, root)
  const identity = manifestIdentity(input, refs)
  let manifest = await readManifest(join(root, MANIFEST_NAME))
  if (!manifest && !input.allowCreate) {
    const partial = await pinDirectoryEntries(root)
    if (partial.length > 0) throw failure('partial screenshot pins lack a complete manifest')
    return null
  }
  if (!manifest) manifest = await createPins(input, root, identity)
  assertManifestIdentity(manifest, identity)
  const entries = await validatePins(root, manifest)
  return Object.freeze({ manifest: Object.freeze(manifest), entries })
}

export async function commitUnitScreenshots({
  sessionOwnerDir, runDir, kind, unitId, generation, admittedPath, parallel, projectedResult,
  behavioralEvidence,
}) {
  const { writeDir, canonicalDir } = screenshotHopPaths({ sessionOwnerDir, runDir, kind, unitId })
  const hop = await copyStagedScreenshots({
    writeDir, canonicalDir,
    ...(behavioralEvidence?.screenshotPins?.length > 0 ? {
      pinnedScreenshots: behavioralEvidence.screenshotPins,
      pinnedManifest: behavioralEvidence.screenshotPinManifest,
    } : {}),
  })
  const attemptScoped = isAttemptResultPath(admittedPath, { runDir, kind, unitId, generation })
  const audit = await auditScreenshots(runDir, { kind, name: unitId }, {
    parallel, admittedResult: attemptScoped ? projectedResult : undefined,
  })
  return Object.freeze({
    screenshotsCount: hop.copied + audit.moved,
    copiedBasenames: hop.basenames,
    canonicalResultDigest: attemptScoped ? canonicalResultSha256(audit.result) : undefined,
  })
}
