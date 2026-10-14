import { copyFile, lstat, mkdir, readdir, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize, parse, sep } from 'node:path'
import {
  assertSafeUnitName,
  objectContainerDir,
  scenarioContainerDir,
  unitRelativePaths,
  unitScreenshotsDir,
} from './unitContainer.mjs'

const SCREENSHOT_BASENAME_RE = /^\d{3}-[a-z0-9]+(?:-[a-z0-9]+)*\.png$/

async function lstatIfPresent(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function assertNoSymlinkComponents(path, label) {
  assertSafeAbsoluteDir(path, label)
  const root = parse(path).root
  const components = path.slice(root.length).split(sep).filter(Boolean)
  let componentPath = root
  let entry = await lstatIfPresent(componentPath)
  if (entry?.isSymbolicLink()) {
    throw new Error(`Invalid ${label} "${componentPath}": symbolic links are not allowed`)
  }

  for (const component of components) {
    if (!entry) return null
    componentPath = join(componentPath, component)
    entry = await lstatIfPresent(componentPath)
    if (entry?.isSymbolicLink() && dirname(componentPath) !== root) {
      throw new Error(`Invalid ${label} "${componentPath}": symbolic links are not allowed`)
    }
  }

  return entry
}

async function assertRealDirectory(path, label) {
  const entry = await assertNoSymlinkComponents(path, label)
  if (!entry?.isDirectory()) throw new Error(`Invalid ${label} "${path}": expected a directory`)
}

async function ensureCanonicalDirectory(canonicalDir) {
  const existing = await assertNoSymlinkComponents(canonicalDir, 'canonicalDir')
  if (!existing) await mkdir(canonicalDir, { recursive: true })
  await assertRealDirectory(canonicalDir, 'canonicalDir')
}

async function stagedScreenshotBasenames(writeDir) {
  const entry = await assertNoSymlinkComponents(writeDir, 'writeDir')
  if (!entry) return []
  if (!entry.isDirectory()) throw new Error(`Invalid writeDir "${writeDir}": expected a directory`)
  const entries = await readdir(writeDir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && SCREENSHOT_BASENAME_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort()
}

function frozenReceipt(countKey, basenames) {
  return Object.freeze({ [countKey]: basenames.length, basenames: Object.freeze(basenames) })
}

function assertKind(kind) {
  if (!['scenario', 'object', 'auxiliary'].includes(kind)) {
    throw new Error(`Invalid screenshot hop kind "${kind}": expected "scenario", "object", or "auxiliary"`)
  }
}

function assertSafeAbsoluteDir(path, label) {
  const normalized = typeof path === 'string' ? normalize(path) : null
  if (!path || !isAbsolute(path) || normalized !== path || parse(path).root === path) {
    throw new Error(`Invalid ${label} "${path}": expected a normalized absolute directory`)
  }
}

function assertSafeScreenshotUnitId(unitId) {
  assertSafeUnitName(unitId, 'unitId')
  if (unitId === '.') throw new Error(`Invalid unitId "${unitId}": dot is not a unit name`)
}

export function screenshotHopPaths({ sessionOwnerDir, runDir, kind, unitId }) {
  assertKind(kind)
  assertSafeAbsoluteDir(sessionOwnerDir, 'sessionOwnerDir')
  assertSafeAbsoluteDir(runDir, 'runDir')
  assertSafeScreenshotUnitId(unitId)
  const unitDir = kind === 'object' ? objectContainerDir(runDir, unitId)
    : kind === 'auxiliary' ? join(runDir, 'auxiliary', unitId)
      : scenarioContainerDir(runDir, unitId)

  return Object.freeze({
    writeDir: join(sessionOwnerDir, '.playwright-cli', unitId),
    canonicalDir: unitScreenshotsDir(unitDir),
    citationPrefix: unitRelativePaths(kind, unitId).screenshotsDir,
  })
}

export async function copyStagedScreenshots({ writeDir, canonicalDir }) {
  const basenames = await stagedScreenshotBasenames(writeDir)
  if (basenames.length === 0) return frozenReceipt('copied', basenames)
  await ensureCanonicalDirectory(canonicalDir)

  for (const name of basenames) {
    const source = join(writeDir, name)
    const destination = join(canonicalDir, name)
    await assertNoSymlinkComponents(source, 'screenshot source')
    await assertNoSymlinkComponents(destination, 'screenshot destination')
    await copyFile(source, destination)
  }

  return frozenReceipt('copied', basenames)
}

export async function clearStagedScreenshots({ writeDir }) {
  const basenames = await stagedScreenshotBasenames(writeDir)
  for (const name of basenames) {
    const source = join(writeDir, name)
    await assertNoSymlinkComponents(source, 'staged screenshot')
    await unlink(source)
  }
  return frozenReceipt('removed', basenames)
}
