import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, readdir, readlink, rename, rm, symlink, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { convertTraceDirectory, recoverTraceMigration } from './evaluationTraceMigration.mjs'

const LEGACY_FILES = Object.freeze(['eval-report.html', 'eval-report.md', 'result-digest.txt', 'result.json'])
const MANAGED = /^\.artifacts\.[0-9a-f-]+\.published$/
const PREPARED_POINTER = /^\.artifacts\.[0-9a-f-]+\.link$/
const TRACE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/
const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
const durableFile = async (path, value) => {
  const handle = await open(path, 'wx', 0o666)
  try { await handle.writeFile(value); await handle.sync() } finally { await handle.close() }
}
const state = async path => {
  try { return await lstat(path) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}
const sorted = values => [...values].toSorted()
const sameNames = (left, right) => JSON.stringify(sorted(left)) === JSON.stringify(sorted(right))
const expectedRootLink = name => join('artifacts', name)
const removeFreshDebris = async (outputDir, currentPublishedName) => {
  const entries = await readdir(outputDir, { withFileTypes: true })
  const debris = entries.filter(entry =>
    (MANAGED.test(entry.name) && entry.name !== currentPublishedName)
    || PREPARED_POINTER.test(entry.name))
  await Promise.all(debris.map(entry => rm(join(outputDir, entry.name), { recursive: true, force: true })))
  if (debris.length) await syncDirectory(outputDir)
}
const managedTarget = async outputDir => {
  const target = await readlink(join(outputDir, 'artifacts'))
  if (!MANAGED.test(target)) throw new Error(`Conflicting evaluation artifacts pointer: ${target}`)
  const targetState = await state(join(outputDir, target))
  if (!targetState?.isDirectory() || targetState.isSymbolicLink()) throw new Error('Managed evaluation artifact generation is invalid')
  return target
}
const publicationNames = async (outputDir, target) => {
  const root = join(outputDir, target)
  const entries = await readdir(root, { withFileTypes: true })
  const files = entries.filter(entry => entry.name !== 'traces')
  if (files.some(entry => !entry.isFile() || entry.isSymbolicLink())) throw new Error('Managed evaluation artifact files are invalid')
  const traceEntries = await readdir(join(root, 'traces'), { withFileTypes: true })
  if (traceEntries.some(entry => !entry.isFile() || entry.isSymbolicLink())) throw new Error('Managed evaluation trace files are invalid')
  return Object.freeze({ files: files.map(entry => entry.name), traces: traceEntries.map(entry => entry.name) })
}
const classify = async outputDir => {
  await recoverTraceMigration(outputDir)
  const artifactState = await state(join(outputDir, 'artifacts'))
  const rootStates = await Promise.all(LEGACY_FILES.map(name => state(join(outputDir, name))))
  const tracesState = await state(join(outputDir, 'traces'))
  const present = rootStates.filter(Boolean).length + (tracesState ? 1 : 0)
  if (!artifactState && present === 0) return Object.freeze({ kind: 'fresh' })
  if (!artifactState) {
    const complete = rootStates.every(item => item?.isFile() && !item.isSymbolicLink())
      && tracesState?.isDirectory() && !tracesState.isSymbolicLink()
    if (complete) return Object.freeze({ kind: 'legacy' })
    throw new Error('Partial legacy evaluation artifact layout; refusing migration')
  }
  if (!artifactState.isSymbolicLink()) throw new Error('Conflicting evaluation artifacts entry; refusing migration')
  const target = await managedTarget(outputDir)
  return Object.freeze({ kind: 'managed', target, names: await publicationNames(outputDir, target) })
}
const validateLegacy = async outputDir => {
  const result = await readFile(join(outputDir, 'result.json'))
  const expected = (await readFile(join(outputDir, 'result-digest.txt'), 'utf8')).trim().replace(/^sha256:/, '')
  if (createHash('sha256').update(result).digest('hex') !== expected) throw new Error('Legacy evaluation result digest mismatch; refusing migration')
  const traces = await readdir(join(outputDir, 'traces'), { withFileTypes: true })
  if (traces.some(entry => !entry.isFile() || entry.isSymbolicLink() || !TRACE_NAME.test(entry.name))) {
    throw new Error('Legacy evaluation traces contain an unknown or conflicting entry; refusing migration')
  }
  return traces.map(entry => entry.name)
}
const copyLegacy = async (outputDir, afterLegacyPointer) => {
  const traceNames = await validateLegacy(outputDir)
  const id = randomUUID()
  const staging = join(outputDir, `.artifacts.${id}.legacy-tmp`)
  const publishedName = `.artifacts.${id}.published`
  const published = join(outputDir, publishedName)
  const pointer = join(outputDir, `.artifacts.${id}.legacy-link`)
  await mkdir(join(staging, 'traces'), { recursive: true })
  let installed = false
  try {
    await Promise.all([
      ...LEGACY_FILES.map(async name => durableFile(join(staging, name), await readFile(join(outputDir, name)))),
      ...traceNames.map(async name => durableFile(join(staging, 'traces', name), await readFile(join(outputDir, 'traces', name)))),
    ])
    await syncDirectory(join(staging, 'traces'))
    await syncDirectory(staging)
    await rename(staging, published)
    await symlink(publishedName, pointer)
    await syncDirectory(outputDir)
    await rename(pointer, join(outputDir, 'artifacts'))
    installed = true
    await syncDirectory(outputDir)
    await afterLegacyPointer({ outputDir, publishedName })
    return Object.freeze({ kind: 'managed', target: publishedName, names: { files: LEGACY_FILES, traces: traceNames } })
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    try { await unlink(pointer) } catch (unlinkError) { if (unlinkError.code !== 'ENOENT') throw unlinkError }
    if (!installed) await rm(published, { recursive: true, force: true })
    throw error
  }
}
const replaceWithLink = async (outputDir, path, target, source) => {
  const current = await state(path)
  if (!current) {
    await symlink(target, path)
    await syncDirectory(dirname(path))
    if (dirname(path) !== outputDir) await syncDirectory(outputDir)
    return
  }
  if (current?.isSymbolicLink()) {
    if (await readlink(path) !== target) throw new Error(`Conflicting evaluation artifact link: ${path}`)
    return
  }
  if (!current?.isFile() || !(await readFile(path)).equals(await readFile(source))) {
    throw new Error(`Conflicting evaluation artifact content: ${path}`)
  }
  const temporary = join(outputDir, `.compat-${randomUUID()}.link`)
  await symlink(target, temporary)
  await rename(temporary, path)
  await syncDirectory(dirname(path))
  if (dirname(path) !== outputDir) await syncDirectory(outputDir)
}
const reconcileManaged = async (outputDir, layout, files) => {
  if (!sameNames(layout.names.files, Object.keys(files))) throw new Error('Managed evaluation file set conflicts with this publication')
  for (const name of layout.names.files) {
    await replaceWithLink(outputDir, join(outputDir, name), expectedRootLink(name), join(outputDir, layout.target, name))
  }
  const tracesPath = join(outputDir, 'traces')
  const tracesState = await state(tracesPath)
  if (!tracesState) {
    await symlink(expectedRootLink('traces'), tracesPath)
    await syncDirectory(outputDir)
    return Object.freeze({ ...layout, traceMode: 'link' })
  }
  if (tracesState?.isSymbolicLink()) {
    if (await readlink(tracesPath) !== expectedRootLink('traces')) throw new Error('Conflicting evaluation traces link')
    return Object.freeze({ ...layout, traceMode: 'link' })
  }
  if (!tracesState?.isDirectory()) throw new Error('Conflicting evaluation traces entry')
  await convertTraceDirectory(outputDir, layout.target, layout.names.traces)
  return Object.freeze({ ...layout, traceMode: 'link' })
}

export const isManagedPublication = name => MANAGED.test(name)
export const withArtifactFence = (outputDir, operation) => createProcessMutex(outputDir, 'evaluation-artifact-publish', {
  operationType: 'evaluation-artifact.publish', busyLabel: 'Evaluation artifact publication',
}).run(operation)

export async function prepareArtifactCompatibility({
  outputDir, files, currentPublishedName, afterLegacyPointer = async () => {},
}) {
  let layout = await classify(outputDir)
  if (layout.kind === 'fresh') {
    await removeFreshDebris(outputDir, currentPublishedName)
    return Object.freeze({ priorTarget: null, created: [], retired: [], deferred: true })
  }
  if (layout.kind === 'legacy') {
    if (!sameNames(Object.keys(files), LEGACY_FILES)) throw new Error('Legacy evaluation file set conflicts with this publication')
    layout = await copyLegacy(outputDir, afterLegacyPointer)
  }
  const managed = await reconcileManaged(outputDir, layout, files)
  return Object.freeze({ priorTarget: managed.target, created: [], retired: [] })
}

export const installFreshArtifactCompatibility = async ({ outputDir, files }) => {
  const created = []
  try {
    for (const name of [...Object.keys(files), 'traces']) {
      await symlink(expectedRootLink(name), join(outputDir, name))
      created.push(join(outputDir, name))
    }
    await syncDirectory(outputDir)
  } catch (error) {
    await removeCompatibilityEntries(created)
    throw error
  }
}

export const removeCompatibilityEntries = async paths => {
  await Promise.all(paths.map(async path => {
    try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }))
  for (const root of new Set(paths.map(dirname))) await syncDirectory(root)
}
