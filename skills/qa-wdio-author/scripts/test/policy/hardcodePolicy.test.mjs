import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const FORBIDDEN = [
  'BCED-5250',
  'BCIN-9122',
  'ItemInfo_Description',
  'itemInfoDescription',
  'ItemInfo',
  'library-item-info-edit-description',
  'ReportEditor_sqlView',
  'reportSqlView',
  'TC81200',
  'homeDashboard',
  'homeReport',
  'folderDocument',
  'folderReport',
  'folderPath',
  'u6btx',
  'pq2sm',
  'tqmsuser',
  'bohu_mstr',
  'synuser',
  'hypernow.microstrategy.com',
  'tec-l-1081462',
  '/Users/xuyin/Documents/Repository/web-dossier',
  '/Users/xuyin/.grok/worktrees',
  'BCED-5250-item-info-description',
  'codex/bcin-9122',
  'web_dossier_ci',
]

const SCAN_PATHS = [
  'SKILL.md',
  'references',
  'scripts/lib',
]

const MUST_NOT_SCAN = [
  'scripts/test',
  'config/environments.json',
  'config/defaults.json',
  'docs/archive',
  'evals',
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

function scannedFiles() {
  return SCAN_PATHS.flatMap((rel) => listFiles(join(SKILL_ROOT, rel)))
}

describe('Stage 6 hard-code policy', () => {
  it('scans SKILL.md, references, and the whole production lib tree', () => {
    const rels = scannedFiles().map((file) => relative(SKILL_ROOT, file))
    expect(rels).toContain('SKILL.md')
    expect(rels.some((rel) => rel.startsWith(`references${join.sep}`) || rel.startsWith('references/'))).toBe(true)
    expect(rels.some((rel) => rel.startsWith('scripts/lib/'))).toBe(true)
    expect(rels.some((rel) => rel.startsWith('scripts/lib/author/'))).toBe(true)
    expect(rels.some((rel) => rel.startsWith('scripts/lib/plan/'))).toBe(true)
    expect(rels.some((rel) => rel.startsWith('scripts/lib/ci/'))).toBe(true)
    expect(rels.some((rel) => rel.startsWith('scripts/lib/bind/'))).toBe(true)
    for (const blocked of MUST_NOT_SCAN) {
      expect(rels.some((rel) => rel === blocked || rel.startsWith(`${blocked}/`)), blocked).toBe(false)
    }
  })

  it('contains no feature, suite, spec, TC, host, user, or head-branch literals', () => {
    const hits = scannedFiles().flatMap((file) => {
      const source = readFileSync(file, 'utf8')
      return FORBIDDEN
        .filter((needle) => hitsIn(source, needle))
        .map((needle) => `${relative(SKILL_ROOT, file)}: ${needle}`)
    })
    expect(hits).toEqual([])
  })
})
