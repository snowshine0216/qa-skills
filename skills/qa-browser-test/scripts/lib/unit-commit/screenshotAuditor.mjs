import { readdir, rename, mkdir, readFile, rmdir } from 'node:fs/promises'
import { join, basename, relative } from 'node:path'
import { objectContainerDir, scenarioContainerDir, unitScreenshotsDir } from './unitContainer.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

function nowSlug() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function slugFromFilename(name) {
  return name
    .replace(/^(screenshot[-_]?\d*[-_]?|step[-_]?\d*[-_]?)/i, '')
    .replace(/\.png$/i, '')
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'capture'
}

async function nextSequence(targetDir) {
  const files = await readdir(targetDir).catch(() => [])
  const max = files.reduce((acc, f) => {
    const m = f.match(/^(\d{3})-/)
    return m ? Math.max(acc, parseInt(m[1], 10)) : acc
  }, 0)
  return max + 1
}

async function listStrayPngs(runDir) {
  const entries = await readdir(runDir, { withFileTypes: true }).catch(() => [])
  return entries.filter(e => e.isFile() && /\.png$/i.test(e.name)).map(e => e.name)
}

function unitDirFor(runDir, currentUnit) {
  if (!currentUnit) return null
  if (currentUnit.kind === 'object') return objectContainerDir(runDir, currentUnit.name)
  if (currentUnit.kind === 'scenario') return scenarioContainerDir(runDir, currentUnit.name)
  return null
}

// Allow-list patterns for repo-root file strays
const ALLOWED_FILE_RE = /^(?:\d{3}-.+|s\d+-.+|scenario\d+-.+|scenario-\d+-.+)\.png$/i

// Allow-list patterns for repo-root directory strays
const ALLOWED_DIR_RE = /^(?:\.shots-.+|\.tmp-screenshots(?:-.+)?|\.screenshots)$/

async function collectAllowedFileStrays(repoRoot) {
  const entries = await readdir(repoRoot, { withFileTypes: true }).catch(() => [])
  return entries
    .filter(e => e.isFile() && ALLOWED_FILE_RE.test(e.name))
    .map(e => e.name)
}

async function collectAllowedDirectoryStrays(repoRoot) {
  const entries = await readdir(repoRoot, { withFileTypes: true }).catch(() => [])
  return entries
    .filter(e => e.isDirectory() && ALLOWED_DIR_RE.test(e.name))
    .map(e => e.name)
}

async function sweepRepoRootStrays(repoRoot, runDir, screenshotsDir) {
  // Safety: skip if repoRoot === runDir to avoid moving run artifacts
  if (repoRoot === runDir) return 0

  const [fileStrays, dirStrays] = await Promise.all([
    collectAllowedFileStrays(repoRoot),
    collectAllowedDirectoryStrays(repoRoot),
  ])

  let seq = await nextSequence(screenshotsDir)
  let swept = 0

  // Move individual stray PNG files
  for (const name of fileStrays) {
    const slug = slugFromFilename(name)
    const newName = `${String(seq).padStart(3, '0')}-${slug}.png`
    seq += 1
    swept += 1
    await rename(join(repoRoot, name), join(screenshotsDir, newName)).catch(() => {})
  }

  // Move stray screenshot directories — filter to regular PNG files only
  for (const dirName of dirStrays) {
    const srcDir = join(repoRoot, dirName)
    // Get entries inside — skip non-regular files and non-PNG files
    const entries = await readdir(srcDir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (!entry.isFile() || !/\.png$/i.test(entry.name)) continue
      const slug = slugFromFilename(entry.name)
      const newName = `${String(seq).padStart(3, '0')}-${slug}.png`
      seq += 1
      swept += 1
      await rename(join(srcDir, entry.name), join(screenshotsDir, newName)).catch(() => {})
    }
    // Remove dir if now empty
    await rmdir(srcDir).catch(() => {})
  }

  return swept
}

async function rewriteErrorScreenshots(runDir, unitDir, moves, admittedResult) {
  if (!unitDir) return null
  const resultPath = join(unitDir, 'result.json')
  let parsed = admittedResult
  if (parsed === undefined) {
    let raw
    try {
      raw = await readFile(resultPath, 'utf8')
    } catch (error) {
      // A sweep may run before a unit has a result; every other read failure is actionable.
      if (error.code === 'ENOENT') return null
      throw error
    }
    parsed = JSON.parse(raw)
  }
  const updatedErrors = Array.isArray(parsed.errors) ? parsed.errors.map((err) => {
    if (!err?.screenshot) return err
    const moved = moves.get(basename(err.screenshot)) || moves.get(err.screenshot)
    return moved ? { ...err, screenshot: moved } : err
  }) : null
  const updatedResult = updatedErrors ? { ...parsed, errors: updatedErrors } : parsed
  const screenshotsChanged = updatedErrors && JSON.stringify(updatedErrors) !== JSON.stringify(parsed.errors)
  if (admittedResult !== undefined || screenshotsChanged) {
    await writeJsonAtomic(resultPath, updatedResult)
  }
  return updatedResult
}

export async function auditScreenshots(runDir, currentUnit, opts = {}) {
  const strays = await listStrayPngs(runDir)

  if (!currentUnit) {
    if (strays.length === 0) return { moved: 0, orphaned: 0 }
    const orphanDir = join(runDir, '_orphan_screenshots', nowSlug())
    await mkdir(orphanDir, { recursive: true })
    for (const name of strays) {
      await rename(join(runDir, name), join(orphanDir, name))
    }
    return { moved: 0, orphaned: strays.length }
  }

  // Attribution is an approximation: all strays found at commit time are assigned to
  // currentUnit. This is correct for the current sequential dispatch model but would
  // misattribute screenshots if units ever ran in parallel.
  const moves = new Map()
  const unitDir = unitDirFor(runDir, currentUnit)
  if (!unitDir) throw new Error(`auditScreenshots: invalid currentUnit kind "${currentUnit.kind}"`)
  const screenshotsDir = unitScreenshotsDir(unitDir)
  await mkdir(screenshotsDir, { recursive: true })
  let seq = await nextSequence(screenshotsDir)
  for (const name of strays) {
    const slug = slugFromFilename(name)
    const newName = `${String(seq).padStart(3, '0')}-${slug}.png`
    seq += 1
    const dest = join(screenshotsDir, newName)
    await rename(join(runDir, name), dest)
    moves.set(name, relative(runDir, dest))
  }
  // Plan C: under parallel lanes the repo-root sweep misattributes strays across lanes
  // (the existing comment at the top of this branch documents this). Skip it when parallel.
  let swept = 0
  if (!opts.parallel) {
    const repoRoot = resolveRepoRoot()
    swept = await sweepRepoRootStrays(repoRoot, runDir, screenshotsDir)
  }
  const result = await rewriteErrorScreenshots(runDir, unitDir, moves, opts.admittedResult)
  return { moved: strays.length + swept, orphaned: 0, result }
}
