// skills/qa-plan-orchestrator/scripts/test/noFeatureCoupling.guard.test.mjs
// Self-validation for the QPO forbidden-tokens guard (mirrors the gap-miner
// guard.test.mjs structure). Uses mkdtempSync — does not touch the live tree.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanForForbiddenTokens } from '../../../../qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qpo-guard-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('QPO guard self-validation (AC-T-14)', () => {
  it('detects a seed token in a synthetic lib file', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, 'dossier\n')
    writeFileSync(join(lib, 'leaky.mjs'), 'const x = "dossier"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('dossier')
  })

  it('\\bios\\b sigil does NOT match the substring inside "scenarios"', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    writeFileSync(join(lib, 'has-scenarios.mjs'), 'const scenarios = []\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings).toEqual([])
  })

  it('\\bios\\b sigil matches "iOS device" (whole word, case-insensitive)', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    writeFileSync(join(lib, 'has-ios.mjs'), 'const x = "iOS device"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
  })

  it('files outside the lib glob (test/) are not scanned', () => {
    const lib = join(dir, 'lib_does_not_exist_yet')
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, 'dossier\n')
    // Create files only under a sibling test/ dir — should not be visited.
    const test = join(dir, 'test'); mkdirSync(test)
    writeFileSync(join(test, 'fake.test.mjs'), 'const x = "dossier"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings).toEqual([])
  })

  it('honors comments and blank lines in forbidden-tokens.txt', () => {
    const lib = join(dir, 'lib'); mkdirSync(lib)
    const tokens = join(dir, 'tokens.txt')
    writeFileSync(tokens, '# a comment\n\ndossier\n')
    writeFileSync(join(lib, 'leaky.mjs'), 'const x = "dossier"\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
  })
})
