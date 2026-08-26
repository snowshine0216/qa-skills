import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const FORBIDDEN = [
  'BCED-5250',
  'ItemInfo_Description',
  'itemInfoDescription',
  'homeDashboard',
  'homeReport',
  'folderDocument',
  'folderReport',
  'folderPath',
]

const SCAN_PATHS = [
  'scripts/lib/cli',
  'scripts/lib/contract',
  'scripts/lib/pipeline',
  'scripts/lib/docs/stageLegendNotes.mjs',
  'references/stage-legend.md',
]

const ALLOWLIST = [
  'scripts/lib/bind',
  'scripts/lib/plan',
  'scripts/lib/author',
  'scripts/lib/local-run',
  'scripts/lib/pr',
  'scripts/lib/ci',
  'scripts/lib/finalize',
  'config/environments.json',
]

function listFiles(path) {
  const stats = statSync(path)
  if (stats.isFile()) return [path]
  return readdirSync(path).flatMap((name) => listFiles(join(path, name)))
}

function hitsIn(source, needle) {
  if (needle === 'folderPath') {
    return /['"`]folderPath['"`]/.test(source)
  }
  return source.includes(needle)
}

describe('Stage 1 hard-code policy', () => {
  it('keeps later-stage tracer modules and alias data off the scan set', () => {
    const scanned = new Set(SCAN_PATHS)
    for (const allowed of ALLOWLIST) {
      expect(scanned.has(allowed), allowed).toBe(false)
      expect(SCAN_PATHS.some((path) => path.startsWith(`${allowed}/`)), allowed).toBe(false)
    }
  })

  it('contains no tracer feature, spec, or bind-role literals in Stage 1 production leaves', () => {
    const files = SCAN_PATHS.flatMap((rel) => listFiles(join(SKILL_ROOT, rel)))
    const hits = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8')
      return FORBIDDEN
        .filter((needle) => hitsIn(source, needle))
        .map((needle) => `${relative(SKILL_ROOT, file)}: ${needle}`)
    })
    expect(hits).toEqual([])
  })
})
