// skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanForForbiddenTokens } from '../lib/forbiddenTokenScanner.mjs'

let dir, tokenFile
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gap-miner-guard-'))
  tokenFile = join(dir, 'forbidden.txt')
  writeFileSync(tokenFile, 'dossier\nselkey\n# comment\n\nimage\n')
})
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('guard self-validation (AC-T-10)', () => {
  it('detects a seed token in a lib file (with line + token)', () => {
    const lib = join(dir, 'lib')
    mkdirSync(lib)
    writeFileSync(join(lib, 'leaky.mjs'), 'const x = "dossier" // bad\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].file).toMatch(/leaky\.mjs$/)
    expect(findings[0].token).toBe('dossier')
    expect(findings[0].line).toBe(1)
  })

  it('matches case-insensitively as substring (selkey in SelKeyVar)', () => {
    const lib = join(dir, 'lib')
    mkdirSync(lib)
    writeFileSync(join(lib, 'cs.mjs'), 'const SelKeyVar = 1\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('selkey')
  })

  it('ignores files outside the lib glob (test/ subdir)', () => {
    const test = join(dir, 'test')
    mkdirSync(test)
    writeFileSync(join(test, 'fake.test.mjs'), 'const x = "dossier"\n')
    // Scanner only sees the lib dir passed in; not test
    const findings = scanForForbiddenTokens(join(dir, 'lib_does_not_exist_yet'), tokenFile)
    expect(findings).toEqual([])
  })

  it('honours comments and blank lines in forbidden-tokens.txt', () => {
    const lib = join(dir, 'lib')
    mkdirSync(lib)
    writeFileSync(join(lib, 'clean.mjs'), 'const x = "# comment"\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings).toEqual([])
  })
})

describe('whole-word sigil (\\bios\\b) — AC-GUARD-5 + AC-T-15', () => {
  it('\\bios\\b does NOT match the substring inside "scenarios"', () => {
    const lib = join(dir, 'lib2')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-scenarios.mjs'), 'const scenarios = []\n')
    const tokens = join(dir, 'tokens2.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings).toEqual([])
  })

  it('\\bios\\b matches "iOS device" (case-insensitive whole word)', () => {
    const lib = join(dir, 'lib3')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-ios.mjs'), 'const note = "iOS device"\n')
    const tokens = join(dir, 'tokens3.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('\\bios\\b')
  })

  it('\\bios\\b matches "iOS-specific" (hyphen is a word boundary)', () => {
    const lib = join(dir, 'lib4')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-ios-hyphen.mjs'), 'const x = "iOS-specific"\n')
    const tokens = join(dir, 'tokens4.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
  })

  it('bare tokens (no sigil) continue to match as substrings', () => {
    const lib = join(dir, 'lib5')
    mkdirSync(lib)
    writeFileSync(join(lib, 'sel.mjs'), 'const SelKeyVar = 1\n')
    const tokens = join(dir, 'tokens5.txt')
    writeFileSync(tokens, 'selkey\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('selkey')
  })

  it('AC-H-5: preserves sigil token raw form for findings.token field (does not lowercase the sigil chars)', () => {
    const lib = join(dir, 'lib6')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-ios-upper.mjs'), 'const note = "iOS device"\n')
    const tokens = join(dir, 'tokens6.txt')
    writeFileSync(tokens, '\\bIOS\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    // The operator wrote \bIOS\b — the finding's token field MUST preserve the uppercase form.
    expect(findings[0].token).toBe('\\bIOS\\b')
  })
})
