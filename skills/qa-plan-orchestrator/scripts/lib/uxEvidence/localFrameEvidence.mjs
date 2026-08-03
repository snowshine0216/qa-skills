// Local UX evidence ingestion. Pure row construction is separated from the
// filesystem edge so a provided frame directory becomes immutable, hash-bound
// evidence in the current run instead of a pointer into an older run.
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, lstat, readFile, readdir, realpath, rename, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

const SCHEMA_VERSION = 1

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const manifestPathFor = (runDir, featureId) => join(runDir, 'context', `figma_frames_manifest_${featureId}.json`)
const targetDirFor = (runDir) => join(runDir, 'context', 'figma_frames')

function buildManifest({ sourcePath, declaredBy, frames }) {
  return {
    schema_version: SCHEMA_VERSION,
    source: { kind: 'provided_local', declared_by: declaredBy || 'operator', path: sourcePath },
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

async function currentTargetsMatch(targetDir, frames) {
  for (const frame of frames) {
    const bytes = await readFile(join(targetDir, frame.filename)).catch(() => null)
    if (!bytes || bytes.length !== frame.bytes || sha256(bytes) !== frame.sha256) return false
  }
  return true
}

async function writeAtomic(path, bytes) {
  const tempPath = `${path}.tmp-${process.pid}-${randomUUID()}`
  await writeFile(tempPath, bytes, { flag: 'wx' })
  await rename(tempPath, path)
}

export async function ingestLocalFrameEvidence({ featureId, sourceDir, runDir, declaredBy = 'operator' } = {}) {
  if (!featureId || !sourceDir || !runDir) throw new Error('featureId, sourceDir, and runDir are required')
  const { sourcePath, rows } = await sourceRows(sourceDir)
  const manifestPath = manifestPathFor(runDir, featureId)
  const targetDir = targetDirFor(runDir)
  const manifest = buildManifest({ sourcePath, declaredBy, frames: publicRows(rows) })
  const existing = await readJson(manifestPath, null)
  if (existing) {
    const same = JSON.stringify(existing) === JSON.stringify(manifest)
      && await currentTargetsMatch(targetDir, manifest.frames)
    if (!same) throw new Error('provided Figma frame evidence changed since this run captured it')
    return { manifest, manifestPath, targetDir, reused: true }
  }

  await mkdir(targetDir, { recursive: true })
  for (const row of rows) await writeAtomic(join(targetDir, basename(row.filename)), row.content)
  await writeJsonAtomic(manifestPath, manifest)
  return { manifest, manifestPath, targetDir, reused: false }
}

export async function validateLocalFrameEvidence({ featureId, runDir } = {}) {
  const manifestPath = manifestPathFor(runDir, featureId)
  const manifest = await readJson(manifestPath, null)
  if (!manifest) return { valid: false, reason: 'no local frame manifest', manifestPath, manifest: null }
  const validShape = manifest.schema_version === SCHEMA_VERSION
    && manifest.source?.kind === 'provided_local'
    && Array.isArray(manifest.frames)
    && manifest.frames.length > 0
  if (!validShape) return { valid: false, reason: 'invalid local frame manifest', manifestPath, manifest }
  const valid = await currentTargetsMatch(targetDirFor(runDir), manifest.frames)
  return {
    valid,
    reason: valid ? `provided_local_frames: ${manifest.frames.length} hash-verified PNG(s)` : 'local frame bytes do not match manifest',
    manifestPath,
    manifest,
  }
}
