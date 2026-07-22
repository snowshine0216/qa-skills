// skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'
import { scanForForbiddenTokens } from '../../../../qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const LIB_DIR = resolve(TEST_DIR, '..', '../lib')
const TOKENS_FILE = join(TEST_DIR, 'forbidden-tokens.txt')

describe('noFeatureCoupling guard (AC-GUARD-1..4, AC-T-13)', () => {
  it('forbidden-tokens.txt exists and contains the §9 seed list (with \\bios\\b sigil)', () => {
    const txt = readFileSync(TOKENS_FILE, 'utf8')
    for (const tok of ['personal view', 'dark mode', '\\bios\\b', 'image', 'dossier', 'shortcut', 'library mobile', 'selkey']) {
      const escapedTok = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      expect(txt).toMatch(new RegExp('^' + escapedTok + '$', 'm'))
    }
  })

  it('scripts/lib/**/*.{mjs,sh} contains zero forbidden tokens (case-insensitive)', () => {
    const findings = scanForForbiddenTokens(LIB_DIR, TOKENS_FILE)
    if (findings.length > 0) {
      const summary = findings.slice(0, 10).map(f => `${f.file}:${f.line} [${f.token}]`).join('\n  ')
      throw new Error(`forbidden-tokens guard found ${findings.length} hits in scripts/lib/. First 10:\n  ${summary}\nResolve per item 005 AC-GUARD-4 (rephrase or add sigil).`)
    }
    expect(findings).toEqual([])
  })
})
