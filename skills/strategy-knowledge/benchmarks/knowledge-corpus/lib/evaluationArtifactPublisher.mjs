import { randomUUID } from 'node:crypto'
import { mkdir, open, rename, rm, symlink, unlink } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import {
  installFreshArtifactCompatibility,
  prepareArtifactCompatibility,
  removeCompatibilityEntries,
  removeManagedGenerations,
  withArtifactFence,
  writeManagedGenerationMarker,
} from './evaluationArtifactMigration.mjs'

const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
const durableFile = async (path, value) => {
  const handle = await open(path, 'wx', 0o666)
  try { await handle.writeFile(value); await handle.sync() } finally { await handle.close() }
}
const removeIfPresent = async path => {
  try { await unlink(path) } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
const SAFE_ARTIFACT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const assertArtifactMap = (label, value, reserved = new Set()) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} artifact map must be an object`)
  }
  for (const name of Object.keys(value)) {
    if (!SAFE_ARTIFACT_NAME.test(name) || Buffer.byteLength(name) > 240) {
      throw new Error(`Unsafe ${label} artifact name: ${name}`)
    }
    if (reserved.has(name)) throw new Error(`Reserved ${label} artifact name: ${name}`)
  }
}
const assertArtifactMaps = (files, traces) => {
  assertArtifactMap('file', files, new Set(['artifacts', 'traces']))
  assertArtifactMap('trace', traces)
}
export async function publishEvaluationArtifacts({
  outputDir, files, traces, beforePublish = async () => {}, afterLegacyPointer = async () => {},
  beforePointerSwitch = async () => {}, afterPointerSwitch = async () => {},
}) {
  assertArtifactMaps(files, traces)
  await mkdir(outputDir, { recursive: true })
  return withArtifactFence(outputDir, () => publishFenced({
    outputDir, files, traces, beforePublish, afterLegacyPointer, beforePointerSwitch, afterPointerSwitch,
  }))
}

async function publishFenced({
  outputDir, files, traces, beforePublish, afterLegacyPointer, beforePointerSwitch, afterPointerSwitch,
}) {
  const id = randomUUID()
  const stagingRoot = join(outputDir, `.artifacts.${id}.tmp`)
  const publishedName = `.artifacts.${id}.published`
  const publishedRoot = join(outputDir, publishedName)
  const pointer = join(outputDir, `.artifacts.${id}.link`)
  await mkdir(stagingRoot)
  await mkdir(join(stagingRoot, 'traces'))
  let compatibility = Object.freeze({ priorTarget: null, created: [], retired: [], retiredGenerations: [] })
  let switched = false
  let priorTarget = null
  try {
    await Promise.all([
      ...Object.entries(files).map(([name, value]) => durableFile(join(stagingRoot, name), value)),
      ...Object.entries(traces).map(([name, value]) => durableFile(join(stagingRoot, 'traces', name), value)),
      writeManagedGenerationMarker(stagingRoot, publishedName),
    ])
    await syncDirectory(join(stagingRoot, 'traces'))
    await syncDirectory(stagingRoot)
    await beforePublish({ outputDir, stagingRoot })
    await rename(stagingRoot, publishedRoot)
    compatibility = await prepareArtifactCompatibility({
      outputDir, files, traces, currentPublishedName: publishedName, afterLegacyPointer,
    })
    priorTarget = compatibility.priorTarget
    await symlink(publishedName, pointer)
    await syncDirectory(outputDir)
    await beforePointerSwitch({ outputDir, publishedName, priorTarget })
    await rename(pointer, join(outputDir, 'artifacts'))
    switched = true
    await syncDirectory(outputDir)
    await afterPointerSwitch({ outputDir, publishedName, priorTarget })
    if (compatibility.deferred) await installFreshArtifactCompatibility({ outputDir, files })
    await removeCompatibilityEntries(compatibility.retired)
    await removeManagedGenerations(outputDir, compatibility.retiredGenerations)
  } catch (error) {
    await removeIfPresent(pointer)
    await rm(stagingRoot, { recursive: true, force: true })
    if (!switched) {
      await rm(publishedRoot, { recursive: true, force: true })
      await removeCompatibilityEntries(compatibility.created)
    }
    await syncDirectory(outputDir)
    throw error
  }
}

export async function publishEvaluationFile(path, value) {
  const root = dirname(path)
  await mkdir(root, { recursive: true })
  const temporary = join(root, `.${basename(path)}.${randomUUID()}.tmp`)
  try {
    await durableFile(temporary, value)
    await rename(temporary, path)
    await syncDirectory(root)
  } catch (error) {
    await removeIfPresent(temporary)
    throw error
  }
}
