// skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'
import { scanForForbiddenTokens } from '../lib/forbiddenTokenScanner.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const LIB_DIR = resolve(TEST_DIR, '../lib')
const TOKENS_FILE = join(TEST_DIR, 'forbidden-tokens.txt')

describe('noFeatureCoupling guard (AC-GUARD-1..5, §9 invariant)', () => {
  it('forbidden-tokens.txt exists and contains the §9 seed list', () => {
    const txt = readFileSync(TOKENS_FILE, 'utf8')
    for (const tok of ['personal view', 'dark mode', '\\bios\\b', 'image', 'dossier', 'shortcut', 'library mobile', 'selkey']) {
      const escapedTok = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      expect(txt).toMatch(new RegExp('^' + escapedTok + '$', 'm'))
    }
  })

  it('scripts/lib/**/*.{mjs,sh} contains zero forbidden tokens (case-insensitive)', () => {
    const findings = scanForForbiddenTokens(LIB_DIR, TOKENS_FILE)
    expect(findings).toEqual([])
  })
})
