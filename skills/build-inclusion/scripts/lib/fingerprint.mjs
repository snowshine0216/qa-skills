// Pure: PR-diff code-token fingerprint of a served (minified) JS file.
// SPEC: tokens added by the PR patch for that file and absent from its removed
// lines; included when every token that occurs in the merge file occurs in the
// served file at least as often (no such token -> unknown). Comments are
// stripped from the merge file only: the served file is minified already, and
// stripping it risks misreading a literal as a comment.
import { stripComments } from './jsComments.mjs'

export { stripComments }

const IDENTIFIER = /(?<![A-Za-z0-9_$])[A-Za-z_$][A-Za-z0-9_$]{5,}/g
const STOP_WORDS = new Set([
  'return', 'function', 'prototype', 'length', 'typeof', 'delete', 'switch',
  'default', 'continue', 'extends', 'export', 'import', 'instanceof', 'undefined',
  'arguments', 'Object', 'String', 'Number', 'Boolean', 'window', 'document',
  'console', 'require', 'define', 'module', 'exports', 'string', 'number',
  'object', 'boolean', 'constructor', 'toString', 'indexOf', 'forEach', 'filter',
  'concat', 'splice', 'hasOwnProperty', 'private', 'public', 'static', 'false',
])

function codeOfPatchLine(line) {
  const text = line.slice(1)
  const trimmed = text.trim()
  if (trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('//')) return ''
  return stripComments(text)
}

function identifiersOf(lines) {
  return new Set(lines.flatMap((line) => codeOfPatchLine(line).match(IDENTIFIER) ?? []))
}

export function distinctiveTokens(patch) {
  const lines = String(patch ?? '').split('\n')
  const added = identifiersOf(lines.filter((l) => l.startsWith('+') && !l.startsWith('+++')))
  const removed = identifiersOf(lines.filter((l) => l.startsWith('-') && !l.startsWith('---')))
  return [...added].filter((t) => !removed.has(t) && !STOP_WORDS.has(t)).sort()
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function countToken(src, token) {
  const pattern = new RegExp(`(?<![A-Za-z0-9_$])${escapeRegExp(token)}(?![A-Za-z0-9_$])`, 'g')
  return (String(src).match(pattern) ?? []).length
}

export function fileFingerprint({ tokens, served, merge }) {
  if (tokens.length === 0) return { verdict: 'unknown', counts: [] }
  const mergeCode = stripComments(merge)
  const counts = tokens.map((token) => ({
    token,
    served: countToken(served, token),
    merge: countToken(mergeCode, token),
  }))
  // A token absent from the merge blob (comment-only, or code the patch line
  // view misread) would pass `served >= 0` vacuously, so it carries no evidence.
  const evidential = counts.filter((c) => c.merge > 0)
  if (evidential.length === 0) return { verdict: 'unknown', counts }
  const included = evidential.every((c) => c.served >= c.merge)
  return { verdict: included ? 'included' : 'not-included', counts }
}

// Any file without evidence makes the PR unknown: an unread file may be the
// one that is missing. A file positively not included still decides.
export function prFingerprint(fileVerdicts) {
  if (fileVerdicts.includes('not-included')) return 'not-included'
  if (fileVerdicts.length === 0 || fileVerdicts.includes('unknown')) return 'unknown'
  return 'included'
}
