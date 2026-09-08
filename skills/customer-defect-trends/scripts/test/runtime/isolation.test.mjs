import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const LIB_ROOT = join(SKILL_ROOT, 'scripts/lib')
const STATIC_ROOT = join(SKILL_ROOT, 'static')
const FONT_ROOT = join(STATIC_ROOT, 'fonts')
const FORBIDDEN = /skills\/customer-defect-triage|tools\/knowledge-dashboard/
const REQUIRED_FONTS = [
  'source-serif-4-latin-700.woff2',
  'source-sans-3-latin-400.woff2',
  'source-sans-3-latin-600.woff2',
  'ibm-plex-mono-latin-500.woff2',
]
const REQUIRED_OFL = [
  'OFL-SourceSerif4.txt',
  'OFL-SourceSans3.txt',
  'OFL-IBMPlexMono.txt',
]

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

describe('import isolation', () => {
  it('production modules do not import customer-defect-triage or knowledge-dashboard', () => {
    const files = walk(LIB_ROOT).filter((path) => path.endsWith('.mjs'))
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.flatMap((path) => {
      const text = readFileSync(path, 'utf8')
      return FORBIDDEN.test(text) ? [path] : []
    })
    expect(offenders).toEqual([])
  })

  it('production modules do not import skills/qa-plan-gap-miner', () => {
    const files = walk(LIB_ROOT).filter((path) => path.endsWith('.mjs'))
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.flatMap((path) => {
      const text = readFileSync(path, 'utf8')
      return /skills\/qa-plan-gap-miner/.test(text) ? [path] : []
    })
    expect(offenders).toEqual([])
  })

  it('static assets do not import customer-defect-triage or knowledge-dashboard', () => {
    const files = walk(STATIC_ROOT).filter((path) => /\.(mjs|js|css|html)$/.test(path))
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.flatMap((path) => {
      const text = readFileSync(path, 'utf8')
      return FORBIDDEN.test(text) ? [path] : []
    })
    expect(offenders).toEqual([])
  })
})

describe('prototype A type', () => {
  it('self-hosts Source Serif 4, Source Sans 3, and IBM Plex Mono woff2 with OFL licenses', () => {
    const theme = readFileSync(join(STATIC_ROOT, 'theme.css'), 'utf8')
    expect(theme).toMatch(/Source Serif 4/)
    expect(theme).toMatch(/Source Sans 3/)
    expect(theme).toMatch(/IBM Plex Mono/)
    for (const name of REQUIRED_FONTS) {
      expect(theme).toContain(name)
      expect(statSync(join(FONT_ROOT, name)).isFile()).toBe(true)
    }
    for (const name of REQUIRED_OFL) {
      const license = readFileSync(join(FONT_ROOT, name), 'utf8')
      expect(license).toMatch(/SIL OPEN FONT LICENSE/i)
    }
    expect(theme).not.toMatch(/fonts\.google|cdn\.jsdelivr|fonts\.gstatic/i)
  })
})
