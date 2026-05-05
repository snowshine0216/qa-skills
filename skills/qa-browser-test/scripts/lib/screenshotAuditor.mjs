import { readdir, rename, mkdir, readFile } from 'node:fs/promises'
import { join, basename, relative } from 'node:path'
import { objectContainerDir, scenarioContainerDir, unitScreenshotsDir } from './unitContainer.mjs'
import { writeJsonAtomic } from '../../../../lib/json-io.mjs'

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

async function rewriteErrorScreenshots(runDir, unitDir, moves) {
  if (moves.size === 0 || !unitDir) return
  const resultPath = join(unitDir, 'result.json')
  let raw
  try { raw = await readFile(resultPath, 'utf8') } catch { return }
  let parsed
  try { parsed = JSON.parse(raw) } catch { return }
  if (!Array.isArray(parsed.errors)) return
  const updated = parsed.errors.map((err) => {
    if (!err?.screenshot) return err
    const moved = moves.get(basename(err.screenshot)) || moves.get(err.screenshot)
    return moved ? { ...err, screenshot: moved } : err
  })
  await writeJsonAtomic(resultPath, { ...parsed, errors: updated })
}

export async function auditScreenshots(runDir, currentUnit) {
  const strays = await listStrayPngs(runDir)
  if (strays.length === 0) return { moved: 0, orphaned: 0 }

  const moves = new Map()

  // Attribution is an approximation: all strays found at commit time are assigned to
  // currentUnit. This is correct for the current sequential dispatch model but would
  // misattribute screenshots if units ever ran in parallel.
  if (currentUnit) {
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
    await rewriteErrorScreenshots(runDir, unitDir, moves)
    return { moved: strays.length, orphaned: 0 }
  }

  const orphanDir = join(runDir, '_orphan_screenshots', nowSlug())
  await mkdir(orphanDir, { recursive: true })
  for (const name of strays) {
    await rename(join(runDir, name), join(orphanDir, name))
  }
  return { moved: 0, orphaned: strays.length }
}
