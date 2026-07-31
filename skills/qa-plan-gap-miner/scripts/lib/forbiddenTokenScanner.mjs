// Pure: scan a directory recursively for any .mjs / .sh file containing a forbidden token.
// AC-GUARD-1..5. Out of scope: tests, fixtures, benchmarks, agent files, references.
// Used by both noFeatureCoupling.test.mjs (the live guard) and noFeatureCoupling.guard.test.mjs
// (which validates the guard itself fires on synthetic violations).
//
// Token semantics:
//   bare token (e.g. a feature-slug string) → case-insensitive substring match
//   sigil token (e.g. "\bios\b") → case-insensitive whole-word match
//
// Escape hatch:
//   `// forbidden-token-allow: <token> <reason>` exempts <token> on that line only.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const isLibFile = (name) => name.endsWith('.mjs') || name.endsWith('.sh')
const SIGIL = '\\b'

// A banned word can also be the product's canonical, cross-feature vocabulary —
// a Surface-coordinate platform name, say — in which case the seed list is
// simply blind: it cannot tell the coupling it exists to catch from the domain
// language the code must speak. Without a way to say so, the only route past
// the guard is to hide the string (a concat, a charcode), which defeats the
// guard silently AND hides the token from grep. So: name the token exactly as
// forbidden-tokens.txt spells it, then say why. Both are required — an
// exemption a reviewer cannot read is not worth having, and one that names no
// token would wave through every other token on the line.
const PRAGMA = 'forbidden-token-allow:'

/** Pure: does this line exempt this token (named verbatim, then justified)? */
const isAllowedOn = (line, rawToken) =>
  line
    .toLowerCase()
    .split(PRAGMA)
    .slice(1)
    .map((rest) => rest.trimStart())
    .some((rest) => rest.startsWith(rawToken) && /^\s+\S/.test(rest.slice(rawToken.length)))

function loadTokens(tokensFile) {
  if (!existsSync(tokensFile)) return []
  // Returns tokens verbatim. Case normalization happens in compileToken for the
  // substring branch only — sigil tokens carry their own case-insensitivity via
  // the 'i' regex flag, and their `raw` field preserves the operator's casing
  // for clearer attribution in findings.
  return readFileSync(tokensFile, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
}

function compileToken(rawToken) {
  if (rawToken.startsWith(SIGIL) && rawToken.endsWith(SIGIL) && rawToken.length > 2 * SIGIL.length) {
    const inner = rawToken.slice(SIGIL.length, rawToken.length - SIGIL.length)
    const escaped = inner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return { raw: rawToken, kind: 'word', regex: new RegExp(`\\b${escaped}\\b`, 'i') }
  }
  // Substring tokens compare against a lowercased line, so the raw must be lowercased here.
  return { raw: rawToken.toLowerCase(), kind: 'substring' }
}

function walk(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) return walk(p)
    if (isLibFile(name)) return [p]
    return []
  })
}

export function scanForForbiddenTokens(libDir, tokensFile) {
  const tokens = loadTokens(tokensFile).map(compileToken)
  if (tokens.length === 0) return []
  const files = walk(libDir)
  const findings = []
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const lower = lines[i].toLowerCase()
      for (const tok of tokens) {
        const hit = tok.kind === 'word' ? tok.regex.test(lines[i]) : lower.includes(tok.raw)
        if (hit && !isAllowedOn(lines[i], tok.raw.toLowerCase())) {
          findings.push({ file, line: i + 1, token: tok.raw })
        }
      }
    }
  }
  return findings
}
