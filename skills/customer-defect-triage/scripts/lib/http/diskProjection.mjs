import { isAbsolute, join, relative, resolve } from 'node:path'

const HOUR_ID = /^run-\d{4}-\d{2}-\d{2}T\d{2}$/

const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0

const isMissing = (error) => error?.code === 'ENOENT'

const isInside = (root, candidate) => {
  const offset = relative(resolve(root), resolve(candidate))
  return Boolean(offset) && !offset.startsWith('..') && !isAbsolute(offset)
}

const generationIdOf = (manifest) => {
  if (isNonEmptyString(manifest?.generationId)) return manifest.generationId
  if (!isNonEmptyString(manifest?.generation)) return null
  return manifest.generation.replace(/^generations\//, '') || null
}

const readJsonIfPresent = async (path, readText) => {
  try {
    const text = await readText(path)
    if (!isNonEmptyString(text)) return null
    return JSON.parse(text)
  } catch (error) {
    if (isMissing(error) || error instanceof SyntaxError) return null
    throw error
  }
}

const listedEntries = async (dir, readdir) => {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries.map((entry) => ({
      name: typeof entry === 'string' ? entry : entry.name,
      directory: typeof entry === 'string' || entry.isDirectory(),
    }))
  } catch (error) {
    if (isMissing(error)) return []
    throw error
  }
}

const hasProjectionFile = async (dir, readdir) => (
  (await listedEntries(dir, readdir)).some((entry) => entry.name === 'projection.json')
)

const usableGenerationPath = async (outputDir, generationId, readText) => {
  if (!isNonEmptyString(generationId) || generationId.includes('..')) return null
  const path = join(outputDir, 'generations', generationId, 'projection.json')
  if (!isInside(outputDir, path)) return null
  return (await readJsonIfPresent(path, readText)) ? path : null
}

const latestHourProjection = async (outputDir, readdir) => {
  const hoursDir = join(outputDir, 'runtime', 'hours')
  const hours = await Promise.all(
    (await listedEntries(hoursDir, readdir))
      .filter((entry) => entry.directory && HOUR_ID.test(entry.name))
      .map(async (entry) => ({
        name: entry.name,
        ready: await hasProjectionFile(join(hoursDir, entry.name), readdir),
      })),
  )
  const ready = hours.filter((entry) => entry.ready).map((entry) => entry.name)
  if (ready.length === 0) return null
  return join(hoursDir, [...ready].sort().at(-1), 'projection.json')
}

export const resolveServeProjectionPath = async ({
  outputDir,
  projectionPath,
  readdir,
  readText,
} = {}) => {
  if (isNonEmptyString(projectionPath)) return projectionPath
  if (!isNonEmptyString(outputDir)) return null
  const generationPath = await usableGenerationPath(
    outputDir,
    generationIdOf(await readJsonIfPresent(join(outputDir, 'manifest.json'), readText)),
    readText,
  )
  return generationPath ?? latestHourProjection(outputDir, readdir)
}

export const readProjectionFile = async (path, readFile) => {
  if (!path) throw new Error('projection path is required')
  return JSON.parse(await readFile(path, 'utf8'))
}

export const createDiskProjectionReader = ({ path, readFile } = {}) => {
  if (path == null) return null
  return async () => readProjectionFile(path, readFile)
}
