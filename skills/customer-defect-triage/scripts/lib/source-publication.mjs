import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

const manifestText = (generation, files) => `${JSON.stringify({
  schemaVersion: 'customer-defect-triage/source-manifest/v1', generation,
  artifactCount: Object.keys(files).length,
}, null, 2)}\n`

const safeRelativePath = (path) => typeof path === 'string' && path && !path.startsWith('/') &&
  !path.split('/').includes('..')

const digest = (text) => createHash('sha256').update(text).digest('hex')

const validateFiles = (files) => {
  const entries = Object.entries(files ?? {})
  if (!entries.length || entries.some(([path, content]) => !safeRelativePath(path) || typeof content !== 'string')) {
    throw new Error('Generation must contain safe, text artifacts')
  }
  return entries.sort(([left], [right]) => left.localeCompare(right))
}

const samePaths = (left, right) => left.length === right.length && left.every((path, index) => path === right[index])

const validateGeneration = async (root, entries, deps, message) => {
  const expected = entries.map(([path]) => path)
  const actual = (await Promise.all((await deps.readdir(root, { recursive: true })).map(async (path) =>
    (await deps.lstat(join(root, path))).isFile() ? path : null))).filter(Boolean).sort()
  if (!samePaths(actual, expected)) throw new Error(`${message} is incomplete`)
  for (const [path, content] of entries) {
    if (await deps.readFile(join(root, path), 'utf8') !== content) throw new Error(`${message} differs`)
  }
}

const existingGeneration = async (root, entries, deps) => {
  try { await deps.lstat(root) } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
  await validateGeneration(root, entries, deps, 'Existing generation')
  return true
}

const writeGeneration = async ({ outputDir, generation, entries, deps }) => {
  const root = resolve(outputDir)
  const generationRoot = resolve(root, generation)
  if (relative(root, generationRoot).startsWith('..')) throw new Error('Generation escapes output directory')
  const candidateRoot = `${generationRoot}.candidate-${deps.nonce()}`
  if (await existingGeneration(generationRoot, entries, deps)) return
  for (const [path, content] of entries) {
    const target = join(candidateRoot, path)
    await deps.mkdir(resolve(target, '..'), { recursive: true })
    await deps.writeFile(target, content, 'utf8')
  }
  await validateGeneration(candidateRoot, entries, deps, 'Staged generation')
  await deps.beforeGenerationRename({ outputDir, generation, candidateRoot })
  await deps.rename(candidateRoot, generationRoot)
}

export const generationDigest = (files) => digest(validateFiles(files)
  .map(([path, content]) => `${path}\n${digest(content)}\n`).join(''))

export async function publishGeneration({ outputDir, generation, files }, overrides = {}) {
  const deps = { lstat, mkdir, readFile, readdir, rename, writeFile, nonce: randomUUID, beforeGenerationRename: async () => {}, beforeManifestRename: async () => {}, ...overrides }
  const entries = validateFiles(files)
  await deps.mkdir(outputDir, { recursive: true })
  await writeGeneration({ outputDir, generation, entries, deps })
  const manifest = manifestText(generation, files)
  const temporaryManifest = join(outputDir, `.manifest.${deps.nonce()}.tmp`)
  await deps.writeFile(temporaryManifest, manifest, 'utf8')
  await deps.beforeManifestRename({ outputDir, generation, manifest })
  await deps.rename(temporaryManifest, join(outputDir, 'manifest.json'))
  return Object.freeze({ generation, manifest, manifestHash: digest(manifest) })
}
