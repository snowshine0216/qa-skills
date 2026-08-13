import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = join(import.meta.dirname, '..', '..')
const TEST_PATH_RE = /(^|\/)(tests?|__tests__)\//
const ALLOWED = new Set([
  'lib/dispatchEnvelope.mjs',
  'skills/qa-plan-orchestrator/scripts/lib/runtimeSetup/sourceCommandRegistry.mjs',
])

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') return []
      return walk(full)
    }
    return [full]
  })
}

const productionRelPaths = () => ['lib', 'skills'].flatMap((root) => walk(join(REPO_ROOT, root)))
  .map((full) => relative(REPO_ROOT, full))
  .filter((relPath) => {
    if (TEST_PATH_RE.test(relPath)) return false
    if (relPath.includes('/evals/')) return false
    return /\.(mjs|js|cjs|sh)$/.test(relPath)
  })

const ENVELOPE_RE = /\.openclaw\b|\?\.openclaw\b|['"]openclaw['"]\s*:/

describe('production scripts do not write the retired envelope key', () => {
  it('finds files to check (the gate is not vacuously green)', () => {
    expect(productionRelPaths().length).toBeGreaterThan(50)
  })

  it('allows the alias only on the dual-read helper and the install-path leftover', () => {
    const offenders = productionRelPaths().flatMap((relPath) => {
      if (ALLOWED.has(relPath)) return []
      const text = readFileSync(join(REPO_ROOT, relPath), 'utf8')
      return ENVELOPE_RE.test(text) ? [relPath] : []
    })
    expect(offenders, offenders.join('\n')).toEqual([])
  })

  it('keeps the allowlisted alias reader and install-path leftover', () => {
    for (const relPath of ALLOWED) {
      const text = readFileSync(join(REPO_ROOT, relPath), 'utf8')
      expect(text, relPath).toMatch(/openclaw/)
    }
    expect(relative(REPO_ROOT, join(REPO_ROOT, 'lib/dispatchEnvelope.mjs'))).toBe('lib/dispatchEnvelope.mjs')
  })
})
