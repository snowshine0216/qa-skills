// Local UX evidence ingestion. Pure row construction is separated from the
// filesystem edge so a provided frame directory becomes immutable, hash-bound
// evidence in the current run instead of a pointer into an older run.
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, lstat, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

const SCHEMA_VERSION = 2
const SUPPORTED_SCHEMA_VERSIONS = new Set([1, SCHEMA_VERSION])

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const manifestPathFor = (runDir, featureId) => join(runDir, 'context', `figma_frames_manifest_${featureId}.json`)
const targetDirFor = (runDir) => join(runDir, 'context', 'figma_frames')

function buildManifest({ sourcePath, declaredBy, runId, capturedAt, frames }) {
  return {
    schema_version: SCHEMA_VERSION,
    source: {
      kind: 'provided_local', declared_by: declaredBy || 'operator', path: sourcePath,
      run_id: runId, captured_at: capturedAt,
    },
    frames,
  }
}

async function sourceRows(sourceDir) {
  const sourcePath = await realpath(sourceDir)
  const entries = await readdir(sourcePath, { withFileTypes: true })
  const pngEntries = entries
    .filter((entry) => entry.name.toLowerCase().endsWith('.png'))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
  if (pngEntries.length === 0) throw new Error(`provided Figma frame directory has no PNG frames: ${sourcePath}`)

  const folded = pngEntries.map((entry) => entry.name.toLowerCase())
  if (new Set(folded).size !== folded.length) throw new Error('provided Figma frame directory has duplicate PNG basenames')

  const rows = []
  for (const entry of pngEntries) {
    const path = join(sourcePath, entry.name)
    const info = await lstat(path)
    if (info.isSymbolicLink()) throw new Error(`provided Figma frame is a symbolic link: ${entry.name}`)
    if (!info.isFile()) throw new Error(`provided Figma frame is not a regular file: ${entry.name}`)
    const bytes = await readFile(path)
    rows.push({ filename: entry.name, bytes: bytes.length, sha256: sha256(bytes), content: bytes })
  }
  return { sourcePath, rows }
}

const publicRows = (rows) => rows.map(({ content: _content, ...row }) => row)

const safePngFilename = filename => typeof filename === 'string'
  && filename.length > 0
  && filename === basename(filename)
  && !filename.includes('\\')
  && filename.toLowerCase().endsWith('.png')

const validManifestNames = frames => Array.isArray(frames)
  && frames.every(frame => safePngFilename(frame.filename))
  && new Set(frames.map(frame => frame.filename.toLowerCase())).size === frames.length

export async function verifyManifestFrameDirectory({ framesDir, frames }) {
  if (!validManifestNames(frames)) return { valid: false, reason: 'manifest has unsafe or duplicate PNG filenames', frames: [] }
  const entries = await readdir(framesDir, { withFileTypes: true }).catch(() => null)
  if (!entries) return { valid: false, reason: 'frame directory is unreadable', frames: [] }
  const pngEntries = entries.filter(entry => entry.name.toLowerCase().endsWith('.png'))
  if (pngEntries.some(entry => entry.isSymbolicLink() || !entry.isFile())) {
    return { valid: false, reason: 'frame directory contains a non-regular PNG', frames: [] }
  }
  const expected = frames.map(frame => frame.filename).sort()
  const actual = pngEntries.map(entry => entry.name).sort()
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    return { valid: false, reason: 'frame directory contains missing or unmanifested PNGs', frames: [] }
  }
  const verified = await Promise.all(frames.map(async frame => {
    const bytes = await readFile(join(framesDir, frame.filename)).catch(() => null)
    if (!bytes || bytes.length !== frame.bytes || sha256(bytes) !== frame.sha256) return null
    return { filename: frame.filename, bytes: bytes.length, sha256: sha256(bytes) }
  }))
  return verified.every(Boolean)
    ? { valid: true, reason: 'all manifest frames verified', frames: verified }
    : { valid: false, reason: 'frame bytes do not match manifest', frames: [] }
}

const currentTargetsMatch = async (targetDir, frames) => (
  await verifyManifestFrameDirectory({ framesDir: targetDir, frames })
).valid

const hasCurrentRunProvenance = (manifest, runDir) => manifest.schema_version === SCHEMA_VERSION
  && manifest.source?.run_id === basename(runDir)
  && Number.isFinite(Date.parse(manifest.source?.captured_at))

async function writeAtomic(path, bytes) {
  const tempPath = `${path}.tmp-${process.pid}-${randomUUID()}`
  await writeFile(tempPath, bytes, { flag: 'wx' })
  await rename(tempPath, path)
}

export async function ingestLocalFrameEvidence({
  featureId, sourceDir, runDir, declaredBy = 'operator', capturedAt = new Date().toISOString(),
} = {}) {
  if (!featureId || !sourceDir || !runDir) throw new Error('featureId, sourceDir, and runDir are required')
  const { sourcePath, rows } = await sourceRows(sourceDir)
  const manifestPath = manifestPathFor(runDir, featureId)
  const targetDir = targetDirFor(runDir)
  const frames = publicRows(rows)
  const existing = await readJson(manifestPath, null)
  if (existing) {
    const same = hasCurrentRunProvenance(existing, runDir)
      && existing.source?.path === sourcePath
      && existing.source?.declared_by === declaredBy
      && JSON.stringify(existing.frames) === JSON.stringify(frames)
      && await currentTargetsMatch(targetDir, existing.frames)
    if (!same) throw new Error('provided Figma frame evidence changed since this run captured it')
    return { manifest: existing, manifestPath, targetDir, reused: true }
  }
  if (!Number.isFinite(Date.parse(capturedAt))) throw new Error('capturedAt must be an ISO date-time')
  const manifest = buildManifest({
    sourcePath, declaredBy, runId: basename(runDir), capturedAt: new Date(capturedAt).toISOString(), frames,
  })

  await mkdir(targetDir, { recursive: true })
  for (const row of rows) await writeAtomic(join(targetDir, basename(row.filename)), row.content)
  await writeJsonAtomic(manifestPath, manifest)
  return { manifest, manifestPath, targetDir, reused: false }
}

export async function validateLocalFrameEvidence({ featureId, runDir } = {}) {
  const manifestPath = manifestPathFor(runDir, featureId)
  const manifest = await readJson(manifestPath, null)
  if (!manifest) return { valid: false, reason: 'no local frame manifest', manifestPath, manifest: null }
  const currentProvenance = manifest.schema_version === SCHEMA_VERSION
    ? hasCurrentRunProvenance(manifest, runDir)
    : true
  const validShape = SUPPORTED_SCHEMA_VERSIONS.has(manifest.schema_version)
    && manifest.source?.kind === 'provided_local'
    && Array.isArray(manifest.frames)
    && manifest.frames.length > 0
    && currentProvenance
  if (!validShape) return { valid: false, reason: 'invalid local frame manifest', manifestPath, manifest }
  const verification = await verifyManifestFrameDirectory({ framesDir: targetDirFor(runDir), frames: manifest.frames })
  const valid = verification.valid
  return {
    valid,
    reason: valid ? `provided_local_frames: ${manifest.frames.length} hash-verified PNG(s)` : verification.reason,
    manifestPath,
    manifest,
  }
}
