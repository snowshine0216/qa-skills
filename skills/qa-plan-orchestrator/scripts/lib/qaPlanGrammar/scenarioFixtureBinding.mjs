// Pure: how a scenario block BINDS to fixtures declared in ## Pre-Requisites.
// Extracted from reviewContracts/fixtureCompatibilityContract.mjs (checklist 4,
// Task 4) so the vacuity lint (Task 5) binds scenarios to fixtures by exactly
// the same rule rather than growing a second, subtly-different copy — the two
// gates must never disagree about which fixtures a scenario references.

import { escapeRegex } from './regexEscape.mjs'

const SCENARIO_MARKER_RE = /^\s*\*\s*/
const PRIORITY_TAG_RE = /^<P\d+>\s*/i

// Pure: the scenario's title (first block line, marker + priority tag stripped).
export function scenarioTitle(block) {
  const firstLine = block.split('\n')[0] || ''
  return firstLine.replace(SCENARIO_MARKER_RE, '').replace(PRIORITY_TAG_RE, '').trim()
}

// Pure: declared fixtures (from ## Pre-Requisites) verbatim-mentioned
// (word-boundary) anywhere in this scenario's own block text — the same
// dead-fixture/reference cross-ref semantics preRequisitesValidator.mjs uses
// for the whole plan, scoped here to one scenario.
export function candidateFixtureNames(block, fixtures) {
  return Object.keys(fixtures).filter((name) => new RegExp(`\\b${escapeRegex(name)}\\b`).test(block))
}
