import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, readdir, readlink, rename, rm, symlink, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createProcessMutex } from '../../../../../tools/knowledge-dashboard/lib/processMutex.mjs'

const LEGACY_FILES = Object.freeze(['eval-report.html', 'eval-report.md', 'result-digest.txt', 'result.json'])
const MANAGED = /^\.artifacts\.[0-9a-f-]+\.published$/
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
const expectedTraceLink = name => join('..', 'artifacts', 'traces', name)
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
  if (tracesState?.isSymbolicLink()) {
    if (await readlink(tracesPath) !== expectedRootLink('traces')) throw new Error('Conflicting evaluation traces link')
    return Object.freeze({ ...layout, traceMode: 'link' })
  }
  if (!tracesState?.isDirectory()) throw new Error('Conflicting evaluation traces entry')
  const entries = await readdir(tracesPath, { withFileTypes: true })
  for (const entry of entries) {
    const path = join(tracesPath, entry.name)
    if (!layout.names.traces.includes(entry.name)) {
      if (!entry.isSymbolicLink() || await readlink(path) !== expectedTraceLink(entry.name)) throw new Error(`Unknown evaluation trace entry: ${entry.name}`)
      continue
    }
    await replaceWithLink(outputDir, path, expectedTraceLink(entry.name), join(outputDir, layout.target, 'traces', entry.name))
  }
  return Object.freeze({ ...layout, traceMode: 'directory' })
}

export const isManagedPublication = name => MANAGED.test(name)
export const withArtifactFence = (outputDir, operation) => createProcessMutex(outputDir, 'evaluation-artifact-publish', {
  operationType: 'evaluation-artifact.publish', busyLabel: 'Evaluation artifact publication',
}).run(operation)

export async function prepareArtifactCompatibility({ outputDir, files, traces, afterLegacyPointer = async () => {} }) {
  let layout = await classify(outputDir)
  if (layout.kind === 'fresh') {
    const created = []
    try {
      for (const name of [...Object.keys(files), 'traces']) {
        await symlink(expectedRootLink(name), join(outputDir, name))
        created.push(join(outputDir, name))
      }
      return Object.freeze({ priorTarget: null, created, retired: [] })
    } catch (error) {
      await removeCompatibilityEntries(created)
      throw error
    }
  }
  if (layout.kind === 'legacy') {
    if (!sameNames(Object.keys(files), LEGACY_FILES)) throw new Error('Legacy evaluation file set conflicts with this publication')
    layout = await copyLegacy(outputDir, afterLegacyPointer)
  }
  const managed = await reconcileManaged(outputDir, layout, files)
  if (managed.traceMode === 'link') return Object.freeze({ priorTarget: managed.target, created: [], retired: [] })
  const directory = join(outputDir, 'traces')
  const present = (await readdir(directory)).filter(name => !name.startsWith('.compat-'))
  const created = []
  for (const name of Object.keys(traces).filter(name => !present.includes(name))) {
    const path = join(directory, name)
    await symlink(expectedTraceLink(name), path)
    created.push(path)
  }
  const retired = present.filter(name => !Object.hasOwn(traces, name)).map(name => join(directory, name))
  await syncDirectory(directory)
  return Object.freeze({ priorTarget: managed.target, created, retired })
}

export const removeCompatibilityEntries = async paths => {
  await Promise.all(paths.map(async path => {
    try { await unlink(path) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }))
  for (const root of new Set(paths.map(dirname))) await syncDirectory(root)
}
