/**
 * evalFixtures.mjs — Pure functions for eval mode fixture operations.
 *
 * No side effects beyond file I/O. All functions are deterministic given the
 * same filesystem state. Used by runPhase.mjs (EVAL_FIXTURES_DIR bypass) and
 * the eval harness (run-eval.mjs).
 */
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

const MANIFEST_FILENAME = 'evidence_manifest.json'
const REQUIRED_MANIFEST_FIELDS = ['files', 'generator_code_hash', 'source_files_hashed']

/**
 * Throw if relPath is absolute or escapes its base directory.
 *
 * Uses path.relative() instead of string startsWith + includes('..') so the
 * check is separator-safe (Windows-compatible) and doesn't false-reject
 * filenames that legitimately contain ".." as literal text (e.g. archive..v2.mjs).
 *
 * @param {string} relPath
 * @param {string} base - Absolute base directory
 */
function assertSafePath(relPath, base) {
  if (isAbsolute(relPath)) {
    throw new Error(`Unsafe path in manifest: ${relPath}`)
  }
  const baseResolved = resolve(base)
  const target = resolve(baseResolved, relPath)
  const rel = relative(baseResolved, target)
  // If the resolved target is outside the base, relative() yields a string
  // that starts with ".." (or is absolute on Windows when drives differ).
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Path traversal detected in manifest: ${relPath}`)
  }
}

// ─── loadManifest ─────────────────────────────────────────────────────────────

/**
 * Read and parse evidence_manifest.json from fixtureDir.
 * Throws if missing, corrupt JSON, or missing required fields.
 *
 * @param {string} fixtureDir - Absolute path to fixture directory
 * @returns {Promise<object>} Parsed manifest object
 */
export async function loadManifest(fixtureDir) {
  const manifestPath = join(fixtureDir, MANIFEST_FILENAME)
  let raw
  try {
    raw = await readFile(manifestPath, 'utf8')
  } catch {
    throw new Error(`evidence_manifest.json not found in fixture dir: ${fixtureDir}`)
  }

  let manifest
  try {
    manifest = JSON.parse(raw)
  } catch (err) {
    throw new Error(`Failed to parse evidence_manifest.json (corrupt JSON): ${err.message}`)
  }

  for (const field of REQUIRED_MANIFEST_FIELDS) {
    if (!(field in manifest)) {
      throw new Error(`evidence_manifest.json is missing required field: ${field}`)
    }
  }

  return manifest
}

// ─── validateManifest ─────────────────────────────────────────────────────────

/**
 * Verify all files listed in evidence_manifest.json exist in fixtureDir and
 * have matching SHA256 checksums. Returns { ok, failures }.
 *
 * @param {string} fixtureDir - Absolute path to fixture directory
 * @returns {Promise<{ ok: boolean, failures: string[] }>}
 */
export async function validateManifest(fixtureDir) {
  const manifest = await loadManifest(fixtureDir)
  const failures = []

  await Promise.all(
    manifest.files.map(async ({ path: relPath, sha256: expectedHash }) => {
      if (typeof relPath !== 'string' || relPath.trim() === '') {
        failures.push(`[INVALID] manifest entry has missing or non-string "path" field`)
        return
      }
      if (typeof expectedHash !== 'string') {
        failures.push(`[INVALID] ${relPath}: missing or non-string "sha256" field`)
        return
      }
      assertSafePath(relPath, fixtureDir)
      const filePath = join(fixtureDir, relPath)
      let content
      try {
        content = await readFile(filePath)
      } catch {
        failures.push(`[MISSING] ${relPath}`)
        return
      }
      const actualHash = createHash('sha256').update(content).digest('hex')
      if (actualHash !== expectedHash) {
        failures.push(`[SHA256 MISMATCH] ${relPath}: expected ${expectedHash.slice(0, 12)}… got ${actualHash.slice(0, 12)}…`)
      }
    })
  )

  return { ok: failures.length === 0, failures }
}

// ─── copyFixtures ─────────────────────────────────────────────────────────────

/**
 * Copy a list of files (relative paths) from fixtureDir to runDir,
 * creating parent directories as needed.
 *
 * @param {string} fixtureDir - Source fixture directory
 * @param {string} runDir - Destination run directory
 * @param {string[]} filePaths - Relative paths to copy
 * @returns {Promise<void>}
 */
export async function copyFixtures(fixtureDir, runDir, filePaths) {
  await Promise.all(
    filePaths.map(async (relPath) => {
      assertSafePath(relPath, fixtureDir)
      assertSafePath(relPath, runDir)
      const src = join(fixtureDir, relPath)
      const dst = join(runDir, relPath)
      await mkdir(dirname(dst), { recursive: true })
      await copyFile(src, dst)
    })
  )
}

// ─── computeCodeHash ──────────────────────────────────────────────────────────

/**
 * Compute a SHA256 hash of the concatenated contents of the given source files
 * (relative to skillRoot). Used to detect when generator code has changed since
 * fixture generation.
 *
 * @param {string} skillRoot - Base directory for source file resolution
 * @param {string[]} sourceFiles - Relative file paths to hash
 * @returns {Promise<string>} Hex SHA256 digest
 */
export async function computeCodeHash(skillRoot, sourceFiles) {
  if (sourceFiles.length === 0) return ''
  const hash = createHash('sha256')
  for (const relPath of sourceFiles) {
    assertSafePath(relPath, skillRoot)
    const content = await readFile(join(skillRoot, relPath))
    // Include path in hash to differentiate same-content files in different positions
    hash.update(relPath, 'utf8')
    hash.update(content)
  }
  return hash.digest('hex')
}

// ─── checkGeneratorCodeHash ───────────────────────────────────────────────────

/**
 * Compare the generator_code_hash in the manifest against the current hash
 * of the source files. Returns { stale, stored, current }.
 *
 * When source_files_hashed is empty or generator_code_hash is empty,
 * returns stale=false (no basis for comparison).
 *
 * @param {string} fixtureDir - Fixture directory containing evidence_manifest.json
 * @param {string} skillRoot - Skill root directory for resolving source file paths
 * @returns {Promise<{ stale: boolean, stored: string, current: string }>}
 */
export async function checkGeneratorCodeHash(fixtureDir, skillRoot) {
  const manifest = await loadManifest(fixtureDir)
  const sourceFiles = manifest.source_files_hashed || []
  const stored = manifest.generator_code_hash || ''

  if (sourceFiles.length === 0 || !stored) {
    return { stale: false, stored, current: stored }
  }

  const current = await computeCodeHash(skillRoot, sourceFiles)
  return { stale: current !== stored, stored, current }
}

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
