/**
 * fixtureDirectoryHash.mjs — recursive fixture-directory hashing.
 *
 * Extracted from evalFixtures.mjs (batch-1 decomposition): this is the
 * "hash a fixture directory tree" responsibility (fixture staleness
 * detection), distinct from evalFixtures.mjs's manifest read/validate/copy
 * boundary. Pure given the same filesystem state.
 */
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'

export async function listRelativeFiles(rootDir, currentDir = rootDir) {
  const entries = await readdir(currentDir, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(entries.map(async (entry) => {
    const fullPath = join(currentDir, entry.name)
    if (entry.isDirectory()) {
      return listRelativeFiles(rootDir, fullPath)
    }
    return [relative(rootDir, fullPath).replace(/\\/g, '/')]
  }))
  return nested.flat().sort((a, b) => a.localeCompare(b))
}

export async function computeDirectoryHash(dirPath, options = {}) {
  const excludedFileNames = new Set(options.excludedFileNames || ['fixture_manifest.json'])
  const hash = createHash('sha256')
  const relPaths = (await listRelativeFiles(dirPath))
    .filter((relPath) => !excludedFileNames.has(basename(relPath)))

  for (const relPath of relPaths) {
    hash.update(relPath, 'utf8')
    hash.update(await readFile(join(dirPath, relPath)))
  }

  return hash.digest('hex')
}

export async function collectFixtureHashes(skillRoot) {
  const fixturesRoot = join(skillRoot, 'benchmarks', 'qa-plan-v2', 'fixtures')
  const featureDirs = await readdir(fixturesRoot, { withFileTypes: true }).catch(() => [])
  const hashes = {}

  for (const entry of featureDirs.filter((candidate) => candidate.isDirectory())) {
    const featureId = entry.name
    const featureRoot = join(fixturesRoot, featureId)
    const baselineDir = join(featureRoot, 'baseline')
    const phaseRoot = join(featureRoot, 'phases')

    const baselineEntries = await readdir(baselineDir).catch(() => null)
    if (baselineEntries !== null) {
      hashes[`${featureId}/baseline`] = await computeDirectoryHash(baselineDir, { excludedFileNames: [] })
    }

    const phaseDirs = await readdir(phaseRoot, { withFileTypes: true }).catch(() => [])
    for (const phaseEntry of phaseDirs.filter((candidate) => candidate.isDirectory())) {
      hashes[`${featureId}/phases/${phaseEntry.name}`] = await computeDirectoryHash(join(phaseRoot, phaseEntry.name))
    }
  }

  return Object.fromEntries(Object.entries(hashes).sort(([left], [right]) => left.localeCompare(right)))
}
