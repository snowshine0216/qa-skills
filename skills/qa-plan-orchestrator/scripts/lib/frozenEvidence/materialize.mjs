import { isAbsolute, relative, resolve } from 'node:path'
import { writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'
import { validateFrozenManifest } from './manifestSchema.mjs'
import { assertPathFreeOfSymlinks, readFrozenManifestSnapshot, readHashedFile } from './manifestIO.mjs'
import {
  buildFrozenRuntimeProjection, frozenRuntimeDigest, frozenRuntimePath, readFrozenRuntime,
} from './runtime.mjs'

const sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const isInside = (root, candidate) => {
  const rel = relative(root, candidate)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function failValidation(result) {
  throw new Error(`frozen manifest validation failed:\n${result.failures.map((failure) => `- ${failure}`).join('\n')}`)
}

function frozenRows(manifest, manifestPath, runDir) {
  const manifestDir = resolve(manifestPath, '..')
  return Object.entries(manifest.families).flatMap(([family, entry]) => (
    entry.status !== 'frozen' ? [] : entry.files.map((file) => ({
      family,
    sourcePath: resolve(manifestDir, file.source_path),
    targetPath: resolve(runDir, file.target_path),
    manifestDir,
    runDir,
    sourceRelativePath: file.source_path,
    targetRelativePath: file.target_path,
      byteSize: file.byte_size,
      sha256: file.sha256,
    }))
  ))
}

async function resolveSnapshot({ snapshot, manifest, manifestPath }) {
  if (snapshot) return snapshot
  const observed = await readFrozenManifestSnapshot(manifestPath)
  if (manifest && !sameJson(manifest, observed.manifest)) {
    throw new Error(`frozen manifest object does not match bound on-disk manifest: ${manifestPath}`)
  }
  return observed
}

async function verifySources(rows) {
  return Promise.all(rows.map(async (row) => {
    await assertPathFreeOfSymlinks({
      root: row.manifestDir, relativePath: row.sourceRelativePath, kind: 'source path',
    })
    const actual = await readHashedFile(row.sourcePath, 'source')
    if (actual.byteSize !== row.byteSize || actual.sha256 !== row.sha256) {
      throw new Error(`frozen source drift for ${row.sourcePath}: expected ${row.byteSize}/${row.sha256}, got ${actual.byteSize}/${actual.sha256}`)
    }
    return { ...row, bytes: actual.bytes }
  }))
}

async function verifyTargetPaths(rows) {
  await Promise.all(rows.map((row) => assertPathFreeOfSymlinks({
    root: row.runDir, relativePath: row.targetRelativePath, allowMissing: true, kind: 'target path',
  })))
}

async function inspectTarget(row) {
  try {
    const actual = await readHashedFile(row.targetPath, 'target')
    if (actual.byteSize !== row.byteSize || actual.sha256 !== row.sha256) {
      throw new Error(`frozen target changed or drifted: ${row.targetPath}`)
    }
    return { ...row, exists: true }
  } catch (error) {
    if (error?.code === 'ENOENT') return { ...row, exists: false }
    throw error
  }
}

async function publishTarget(row) {
  if (row.exists) return row
  try {
    await writeFileAtomicExclusive(row.targetPath, row.bytes)
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    return inspectTarget(row)
  }
  return row
}

async function assertRuntime(runtimePath, runtime) {
  const existing = await readFrozenRuntime({ runDir: resolve(runtimePath, '..', '..'), verifyBinding: false })
  if (existing !== null && !sameJson(existing, runtime)) throw new Error(`frozen runtime changed: ${runtimePath}`)
  return existing !== null
}

async function publishRuntime(runtimePath, runtime, exists) {
  if (exists) return
  try {
    await writeFileAtomicExclusive(runtimePath, `${JSON.stringify(runtime, null, 2)}\n`)
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const winner = await readFrozenRuntime({ runDir: resolve(runtimePath, '..', '..'), verifyBinding: false })
    if (!sameJson(winner, runtime)) throw new Error(`frozen runtime changed: ${runtimePath}`)
  }
}

export async function materializeFrozenEvidence({ snapshot, manifest, manifestPath, runDir } = {}) {
  const canonicalSnapshot = await resolveSnapshot({ snapshot, manifest, manifestPath })
  const validation = validateFrozenManifest(canonicalSnapshot.manifest, { manifestPath: canonicalSnapshot.manifestPath })
  if (!validation.ok) failValidation(validation)
  if (!isAbsolute(runDir)) throw new Error('runDir must be an absolute path')

  const frozenManifest = validation.manifest
  const rows = frozenRows(frozenManifest, canonicalSnapshot.manifestPath, runDir)
  if (rows.some((row) => !isInside(runDir, row.targetPath))) throw new Error('frozen target path resolves outside runDir')
  const sourced = await verifySources(rows)
  await verifyTargetPaths(sourced)
  const inspected = await Promise.all(sourced.map(inspectTarget))
  const runtime = buildFrozenRuntimeProjection(frozenManifest, canonicalSnapshot)
  const runtimePath = frozenRuntimePath(runDir)
  await assertPathFreeOfSymlinks({
    root: runDir, relativePath: relative(runDir, runtimePath), allowMissing: true, kind: 'runtime path',
  })
  const runtimeExists = await assertRuntime(runtimePath, runtime)
  const published = await Promise.all(inspected.map(publishTarget))
  await publishRuntime(runtimePath, runtime, runtimeExists)
  return {
    manifestDigest: canonicalSnapshot.manifestDigest,
    runtimeDigest: frozenRuntimeDigest(runtime),
    materialized: published.map(({
      bytes: _bytes, byteSize: _byteSize, exists: _exists, manifestDir: _manifestDir, runDir: _runDir,
      sourceRelativePath: _sourceRelativePath, targetRelativePath: _targetRelativePath, ...row
    }) => row),
  }
}
