// Pure: indent scanning + contiguous leading level-3 declaration lift
// (Applies to / Iterates / Requires / Fixture isolation / Risk refs, any
// order). Extracted from parseQaPlan.mjs so that module stays at its size
// ratchet. Behavior is byte-identical, including RISK refs skip and malformed
// Iterates / Fixture isolation falling through as a step (ADR 0012).

import {
  parseIteratesLine, parseMatrixLine, parseFixtureIsolationLine,
  APPLIES_TO_RE, ITERATES_RE, RISK_REFS_RE,
} from './planGrammar.mjs'
import { parseRequiresLine } from '../../../../../lib/fixture-capabilities.mjs'

const INDENT_UNIT = 4
const BULLET_RE = /^(\s*)[-*] /

// Pure: determine indentation level (each 4 spaces = 1 level)
// Recognizes both "- " and "* " bullets.
export function indentLevel(line) {
  const match = line.match(BULLET_RE)
  if (!match) return -1
  return Math.round(match[1].length / INDENT_UNIT)
}

// Pure: strip leading "- " or "* " and whitespace from a line
export function stripBullet(line) {
  return line.replace(/^\s*[-*] /, '').trim()
}

// Pure: one leading level-3 declaration, or null to stop the contiguous run.
// Malformed Iterates (ADR 0012) returns null so the leaf falls through as a step.
function liftDeclarationLeaf(leaf) {
  if (APPLIES_TO_RE.test(leaf)) return { matrix: parseMatrixLine(leaf) }
  if (ITERATES_RE.test(leaf)) {
    const parsed = parseIteratesLine(leaf)
    return parsed ? { iterates: parsed } : null
  }
  const requiresLine = parseRequiresLine(leaf)
  if (requiresLine) return { requires: requiresLine.requirements }
  const fixtureIsolation = parseFixtureIsolationLine(leaf)
  if (fixtureIsolation) return { fixtureIsolation }
  if (RISK_REFS_RE.test(leaf)) return { skip: true }
  return null
}

// Pure: consume the contiguous leading level-3 declaration run (Applies to /
// Iterates / Requires / Fixture isolation / Risk refs, any order). Stops at
// the first real step. Isolation values are collected here; conflict is
// thrown later at scenario push where the id is known.
export function liftLeadingDeclarations(lines, startIdx) {
  let stepStart = startIdx
  let matrix = []
  const iterates = []
  const requiresCapabilities = []
  const fixtureIsolationValues = []
  while (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
    const lifted = liftDeclarationLeaf(stripBullet(lines[stepStart]))
    if (!lifted) break
    if ('matrix' in lifted) matrix = lifted.matrix
    else if ('iterates' in lifted) iterates.push(lifted.iterates)
    else if ('requires' in lifted) requiresCapabilities.push(...lifted.requires)
    else if ('fixtureIsolation' in lifted) fixtureIsolationValues.push(lifted.fixtureIsolation)
    stepStart += 1
  }
  return { stepStart, matrix, iterates, requiresCapabilities, fixtureIsolationValues }
}

// Pure: level-3 Fixture isolation lines anywhere in the scenario block.
export function collectStrayFixtureIsolation(rawLines) {
  return rawLines
    .filter((rawLine) => indentLevel(rawLine) === 3)
    .map((rawLine) => parseFixtureIsolationLine(stripBullet(rawLine)))
    .filter(Boolean)
}

// Pure: 0 values → null, 1 unique → that value, 2+ distinct → coded throw.
export function resolveFixtureIsolation({ leadingValues, strayValues, scenarioId }) {
  const unique = [...new Set([...(leadingValues ?? []), ...(strayValues ?? [])])]
  if (unique.length <= 1) return unique[0] ?? null
  const error = new Error(`Fixture isolation conflict on ${scenarioId}`)
  error.code = 'FIXTURE_ISOLATION_CONFLICT'
  throw error
}
