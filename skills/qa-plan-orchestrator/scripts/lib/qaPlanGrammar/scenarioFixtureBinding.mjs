// Pure: how a scenario block BINDS to fixtures declared in ## Pre-Requisites.
// Extracted from reviewContracts/fixtureCompatibilityContract.mjs (checklist 4,
// Task 4) so the vacuity lint (Task 5) binds scenarios to fixtures by exactly
// the same rule rather than growing a second, subtly-different copy — the two
// gates must never disagree about which fixtures a scenario references.

import { escapeRegex } from './regexEscape.mjs'
import { parseCommonSetup } from '../../../../qa-browser-test/scripts/lib/test-plan/commonSetup.mjs'

// The `## Common Setup` id grammar, shared verbatim with qa-browser-test's
// commonSetup.mjs (`CS-1`, `CS-p1-1`, `CS-su-p1-1`, …).
const CS_REF_RE = /From Common Setup (CS-[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*)/g

/**
 * Pure: the text a scenario's fixture references may live in — its own block
 * PLUS the steps of every `## Common Setup` block it cites.
 *
 * The phase4a contract MANDATES hoisting a shared preamble into `## Common
 * Setup`, so in real plans the fixture name appears only there and the scenario
 * says just "From Common Setup CS-1". Binding on the block alone found zero
 * fixtures for 83/83 BCIN-8337 scenarios — it would have hard-failed every one.
 */
export function scenarioBindingText(block, commonSetupBlocks) {
  const citedIds = new Set([...block.matchAll(CS_REF_RE)].map((match) => match[1]))
  if (citedIds.size === 0) return block
  const citedText = commonSetupBlocks
    .filter((setup) => citedIds.has(setup.id))
    .flatMap((setup) => setup.steps.map((step) => step.action))
    .join('\n')
  return citedText ? `${block}\n${citedText}` : block
}

// Pure: re-export so both gates resolve Common Setup through one call.
export function commonSetupBlocks(planText) {
  return parseCommonSetup(planText)
}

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
