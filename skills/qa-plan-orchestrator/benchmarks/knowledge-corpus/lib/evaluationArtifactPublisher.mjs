import { randomUUID } from 'node:crypto'
import { mkdir, open, readlink, rename, rm, symlink, unlink } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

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
const linkNames = files => [...Object.keys(files), 'traces']
const expectedLink = name => join('artifacts', name)
const ensureCompatibilityLinks = async (outputDir, files) => {
  const created = []
  try {
    for (const name of linkNames(files)) {
      try {
        await symlink(expectedLink(name), join(outputDir, name))
        created.push(name)
      } catch (error) {
        if (error.code !== 'EEXIST' || await readlink(join(outputDir, name)) !== expectedLink(name)) throw error
      }
    }
    return Object.freeze(created)
  } catch (error) {
    await Promise.all(created.map(name => removeIfPresent(join(outputDir, name))))
    throw error
  }
}
const currentTarget = async outputDir => {
  try { return await readlink(join(outputDir, 'artifacts')) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

export async function publishEvaluationArtifacts({
  outputDir, files, traces, beforePublish = async () => {},
}) {
  await mkdir(outputDir, { recursive: true })
  const id = randomUUID()
  const stagingRoot = join(outputDir, `.artifacts.${id}.tmp`)
  const publishedName = `.artifacts.${id}.published`
  const publishedRoot = join(outputDir, publishedName)
  const pointer = join(outputDir, `.artifacts.${id}.link`)
  await mkdir(stagingRoot)
  await mkdir(join(stagingRoot, 'traces'))
  let links = []
  let switched = false
  let priorTarget = null
  try {
    await Promise.all([
      ...Object.entries(files).map(([name, value]) => durableFile(join(stagingRoot, name), value)),
      ...Object.entries(traces).map(([name, value]) => durableFile(join(stagingRoot, 'traces', name), value)),
    ])
    await syncDirectory(join(stagingRoot, 'traces'))
    await syncDirectory(stagingRoot)
    await beforePublish({ outputDir, stagingRoot })
    await rename(stagingRoot, publishedRoot)
    links = await ensureCompatibilityLinks(outputDir, files)
    priorTarget = await currentTarget(outputDir)
    await symlink(publishedName, pointer)
    await syncDirectory(outputDir)
    await rename(pointer, join(outputDir, 'artifacts'))
    switched = true
    await syncDirectory(outputDir)
    if (priorTarget?.startsWith('.artifacts.') && priorTarget !== publishedName) {
      await rm(join(outputDir, priorTarget), { recursive: true, force: true })
      await syncDirectory(outputDir)
    }
  } catch (error) {
    await removeIfPresent(pointer)
    await rm(stagingRoot, { recursive: true, force: true })
    if (!switched) {
      await rm(publishedRoot, { recursive: true, force: true })
      await Promise.all(links.map(name => removeIfPresent(join(outputDir, name))))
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
