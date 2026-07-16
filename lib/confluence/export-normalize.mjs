// Nested->flat normalization for `confluence export` output (spec §6, plan
// Task 8). The real confluence-cli always lands the export one level deep
// under a directory named after the page title
// (<destDir>/<title>/<filename>), regardless of --dest/--file. This module
// locates that directory, reads the sibling `.confluence-export.json`
// metadata for the real page title, and promotes the file to the flat path
// the rest of the pipeline expects. Carried over from
// skills/qa-plan-orchestrator/scripts/lib/siblingPlanFetch.mjs's
// buildDefaultDeps/normalizeExportedPage/findNestedPageFile — inlined here
// (not imported) because lib/ must not depend on a skills/ package.
import { access, readdir, readFile, rename, rm, rmdir } from 'node:fs/promises'
import { join } from 'node:path'

const EXPORT_METADATA_FILE = '.confluence-export.json'

async function pathExists(path) {
  try { await access(path); return true } catch { return false }
}

async function readExportTitle(dir, fallbackTitle) {
  try {
    const parsed = JSON.parse(await readFile(join(dir, EXPORT_METADATA_FILE), 'utf8'))
    return typeof parsed.title === 'string' && parsed.title ? parsed.title : fallbackTitle
  } catch {
    return fallbackTitle
  }
}

async function findNestedExportDir(destDir, filename) {
  let entries = []
  try { entries = await readdir(destDir, { withFileTypes: true }) } catch { return null }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const nestedDir = join(destDir, entry.name)
    if (await pathExists(join(nestedDir, filename))) return nestedDir
  }
  return null
}

// I/O edge: returns { title } once `flatPath` is guaranteed to exist (either
// it already did, or the nested file was promoted), or null when the export
// produced no findable file at all (flat or nested).
export async function normalizeExport({ destDir, filename, flatPath, fallbackTitle }) {
  if (await pathExists(flatPath)) return { title: await readExportTitle(destDir, fallbackTitle) }
  const nestedDir = await findNestedExportDir(destDir, filename)
  if (!nestedDir) return null
  const title = await readExportTitle(nestedDir, fallbackTitle)
  await rename(join(nestedDir, filename), flatPath)
  await rm(join(nestedDir, EXPORT_METADATA_FILE), { force: true }).catch(() => {})
  await rmdir(nestedDir).catch(() => {}) // only succeeds once the subdir is empty; non-empty is left alone
  return { title }
}
