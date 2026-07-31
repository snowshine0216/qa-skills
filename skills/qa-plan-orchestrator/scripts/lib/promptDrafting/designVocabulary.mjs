// Pure helpers for extracting the per-feature design vocabulary from structured CT rows.
//
// The design vocabulary is the set of identifier tokens that the design author
// wrapped in backticks inside design_contracts_<feature-id>.md. Those tokens
// name internal-state contracts (mode flags, registries, named tree nodes,
// enum values, ordered lifecycle calls) that the QA draft must assert
// verbatim — they are the "model-state language" the design promises will hold
// after the operation runs.
//
// The vocabulary is fed to:
//   1. validateExecutableSteps — to exempt these tokens from the camelCase
//      ban, since model-state assertions necessarily contain identifiers.
//   2. validateInternalStateInvariants — to require that every vocabulary
//      token appears verbatim somewhere in the draft, as a scenario assertion.
//   3. The Phase 4a prompt — so the drafter knows which tokens are PERMITTED
//      at leaf depth (the inverse of the "do not use" list).
//   4. The Phase 5a reviewer rubric — so INTERNAL_MODEL_PARITY only passes
//      when every vocabulary token grep-matches in the draft.
//
// Generic across features: no per-feature hardcoding. A feature without
// design_contracts_<feature-id>.md gets an empty vocabulary and the existing
// camelCase ban remains in force — no regression for older runs.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Match identifier-shape tokens inside a `...` span:
//   - alphanumerics + dots + underscores, must start with a letter or underscore
//   - dotted paths are kept whole (`defn.gi`, `box.m`, `EnumCopyMoveTypes.SELECTOR`)
//   - call-suffix `()` and bracketed subscripts are stripped before matching
//
// Multiple identifiers inside one backtick span (e.g. `getCopyMoveType(EnumRWUnitType.SELECTOR)`)
// each yield a separate token so the validator can match any one of them
// verbatim in the draft.
//
// Patterns are constructed per call to avoid `lastIndex` leakage when the
// helpers are invoked repeatedly from the same module.
const identTokenPattern = () => /[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/g
const backtickSpanPattern = () => /`([^`\n]+)`/g

function tableCells(line) {
  const protectedPipes = String(line).replace(/\\\|/g, '\u0000')
  return protectedPipes
    .replace(/^\s*\|/, '')
    .replace(/\|\s*$/, '')
    .split('|')
    .map((cell) => cell.replace(/\u0000/g, '|').trim())
}

function structuredAssertions(text) {
  const lines = String(text || '').split('\n')
  const assertions = []
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^\s*\|/.test(lines[index])) continue
    const header = tableCells(lines[index]).map((cell) => cell.toLowerCase())
    const contractAt = header.indexOf('contract_id')
    const assertionAt = header.indexOf('testable_assertion')
    if (contractAt === -1 || assertionAt === -1) continue
    for (let rowIndex = index + 2; rowIndex < lines.length && /^\s*\|/.test(lines[rowIndex]); rowIndex += 1) {
      const cells = tableCells(lines[rowIndex])
      if (/^CT\d+$/i.test(cells[contractAt] || '')) assertions.push(cells[assertionAt] || '')
      index = rowIndex
    }
  }
  return assertions
}

// Tokens that already pass the validator's camelCase ban or are too short to
// usefully constrain. Excluded so the vocabulary stays signal-heavy.
const VOCAB_STOPWORDS = new Set([
  'true', 'false', 'null', 'undefined',
  'this', 'self', 'that', 'it',
  'i', 'a', 'an', 'the', 'on', 'in', 'of', 'to', 'is', 'as', 'at', 'be',
  'and', 'or', 'not', 'if', 'else', 'for', 'while',
  'GET', 'POST', 'PUT', 'DELETE', 'PATCH',
])

/**
 * Pure: extract design vocabulary tokens from a design_contracts markdown body.
 * Returns a Set of distinct identifier tokens that appear inside backtick spans.
 *
 * @param {string} text - the full design_contracts_<feature-id>.md body
 * @returns {Set<string>}
 */
export function extractDesignVocabulary(text) {
  const vocab = new Set()
  if (typeof text !== 'string' || text.length === 0) return vocab
  const spanRe = backtickSpanPattern()
  let span
  const assertions = structuredAssertions(text).join('\n')
  while ((span = spanRe.exec(assertions)) !== null) {
    const inner = span[1]
    for (const match of inner.match(identTokenPattern()) || []) {
      // Require at least one identifier-like character or a dot — drops bare digits.
      if (!/[A-Za-z_]/.test(match)) continue
      if (match.length < 2) continue
      if (VOCAB_STOPWORDS.has(match)) continue
      vocab.add(match)
    }
  }
  return vocab
}

/**
 * I/O: load the design vocabulary for a feature, or return an empty Set if
 * the design_contracts file is absent or unreadable.
 *
 * @param {string} runDir - run output directory
 * @param {string} featureId - feature key (e.g. "BCED-4819")
 * @returns {Promise<Set<string>>}
 */
export async function loadDesignVocabulary(runDir, featureId) {
  if (!runDir || !featureId) return new Set()
  const path = join(runDir, 'context', `design_contracts_${featureId}.md`)
  let raw = ''
  try {
    raw = await readFile(path, 'utf8')
  } catch {
    return new Set()
  }
  return extractDesignVocabulary(raw)
}

/**
 * Pure: does this whitespace-bounded word match any vocabulary token?
 *
 * The validator is a substring scanner over leaf lines. A vocabulary entry
 * counts as matching when:
 *   - the word is identical to a vocab token, OR
 *   - the word, with a trailing call-suffix `()` or subscript `[...]` stripped,
 *     matches a vocab token, OR
 *   - any dotted prefix of the word matches a vocab token
 *     (so `defn.gi.uuid` matches when `defn.gi` is in vocab).
 *
 * @param {string} word - whitespace-bounded token, already stripped of edge punctuation
 * @param {Set<string>} vocab - design vocabulary
 * @returns {boolean}
 */
export function isDesignVocabularyMatch(word, vocab) {
  if (!word || !vocab || vocab.size === 0) return false
  if (vocab.has(word)) return true
  // Strip a single trailing call / subscript / bracketed group with its content,
  // then strip any residual edge punctuation. `foo(x)` -> `foo`, `bar[0]` -> `bar`.
  const trimmed = word
    .replace(/\([^)]*\)$/, '')
    .replace(/\[[^\]]*\]$/, '')
    .replace(/\{[^}]*\}$/, '')
    .replace(/[()[\]{}]+$/, '')
    .replace(/^[()[\]{}]+/, '')
  if (trimmed && trimmed !== word && vocab.has(trimmed)) return true
  // Dotted prefixes of the trimmed word — `box.m.something` matches `box.m`.
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.')
    for (let i = parts.length; i > 0; i -= 1) {
      const prefix = parts.slice(0, i).join('.')
      if (vocab.has(prefix)) return true
    }
  }
  // Fallback: extract every identifier-shape sub-token from the word and match
  // against the vocab. This covers cases where a backticked design-contract
  // span produces a compound word at leaf depth — e.g. the whitespace-bounded
  // token `getCopyMoveType(EnumRWUnitType.SELECTOR)` glues two vocabulary
  // identifiers via parentheses, and neither the whole word nor any dotted
  // prefix of the trimmed form is in vocab on its own.
  const subTokenRe = /[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/g
  const subTokens = word.match(subTokenRe) || []
  for (const sub of subTokens) {
    if (vocab.has(sub)) return true
    if (sub.includes('.')) {
      const parts = sub.split('.')
      for (let i = parts.length; i > 0; i -= 1) {
        const prefix = parts.slice(0, i).join('.')
        if (vocab.has(prefix)) return true
      }
    }
  }
  return false
}
