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

// The escape hatch for the case the seed list cannot distinguish: a banned word
// that is ALSO the product's canonical, cross-feature vocabulary (a Surface-
// coordinate platform, say). Without it the only way past the guard is to hide
// the string — a concat or a charcode — which defeats the guard silently and
// hides the token from grep too. A pragma is the opposite: loud, greppable, and
// reviewed. Hence the two hard requirements below (name the token, give a
// reason): an exemption nobody can read is not an exemption worth having.
describe('allow-pragma — a named, justified, line-scoped exemption', () => {
  const libWith = (name, body) => {
    const lib = join(dir, name)
    mkdirSync(lib)
    writeFileSync(join(lib, 'src.mjs'), body)
    return lib
  }

  it('exempts the token it names, on the line carrying the pragma', () => {
    const lib = libWith('p1', 'const x = "dossier" // forbidden-token-allow: dossier registry vocabulary\n')
    expect(scanForForbiddenTokens(lib, tokenFile)).toEqual([])
  })

  it('does NOT exempt without a reason — naming the token alone is not enough', () => {
    const lib = libWith('p2', 'const x = "dossier" // forbidden-token-allow: dossier\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('dossier')
  })

  it('does NOT exempt a token the pragma did not name', () => {
    const lib = libWith('p3', 'const x = "dossier" // forbidden-token-allow: selkey wrong token named\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('dossier')
  })

  it('exempts only the named token — others on the same line still fire', () => {
    const lib = libWith('p4', 'const x = "dossier image" // forbidden-token-allow: dossier registry vocabulary\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('image')
  })

  it('is line-scoped — the next line is still scanned', () => {
    const lib = libWith('p5', 'const a = "dossier" // forbidden-token-allow: dossier registry vocabulary\nconst b = "dossier"\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].line).toBe(2)
  })

  it('requires a word boundary after the token — a longer word is not the token', () => {
    const lib = libWith('p6', 'const x = "image" // forbidden-token-allow: images are fine\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('image')
  })

  it('names a sigil token in its forbidden-tokens.txt spelling, case-insensitively', () => {
    const lib = libWith('p7', 'const platform = "iOS" // forbidden-token-allow: \\bIOS\\b Surface-coordinate platform\n')
    const tokens = join(dir, 'sigil.txt')
    writeFileSync(tokens, '\\bios\\b\n')
    expect(scanForForbiddenTokens(lib, tokens)).toEqual([])
  })

  it('exempts a multi-word token', () => {
    const lib = libWith('p8', 'const m = "library mobile" // forbidden-token-allow: library mobile canonical surface\n')
    const tokens = join(dir, 'multi.txt')
    writeFileSync(tokens, 'library mobile\n')
    expect(scanForForbiddenTokens(lib, tokens)).toEqual([])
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
