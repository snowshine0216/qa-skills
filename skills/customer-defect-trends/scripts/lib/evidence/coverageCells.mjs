import {
  assertionRefOf,
  buildCoverageCellIdentity,
  freezeDeep,
} from './coverageCellIdentity.mjs'
import {
  analyticsStatus,
  assertionsForRequirement,
  attemptsForAssertion,
  classifyExecuted,
  classifyPassing,
  classifyPlanned,
  planOfAssertion,
} from './coverageCellStatus.mjs'
import { occurredAt } from './executionOrder.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function attemptRefOf(attempt) {
  return attempt.attemptRef ?? null
}

function evidenceFor(requirement, mappedAssertions, mappedAttempts, inventory) {
  return [...new Set([
    ...listed(requirement.evidenceIds),
    ...listed(inventory?.evidenceIds),
    ...mappedAssertions.flatMap((row) => listed(row.evidenceIds)),
    ...mappedAttempts.flatMap((row) => listed(row.evidenceIds)),
  ])]
}

function mappedAttemptsFor(requirement, assertions, attempts, plans) {
  return assertionsForRequirement(requirement, assertions).flatMap((assertion) => (
    attemptsForAssertion(assertion, attempts, planOfAssertion(assertion, plans))
  ))
}

function orderAttemptIds(attempts) {
  return [...attempts]
    .sort((left, right) => String(occurredAt(left) ?? '').localeCompare(String(occurredAt(right) ?? '')))
    .map(attemptRefOf)
    .filter(Boolean)
}

function buildCell(requirement, input) {
  const assertions = listed(input.assertions).map((row) => ({
    ...row,
    assertionRef: row.assertionRef ?? assertionRefOf(row),
  }))
  const mappedAssertions = assertionsForRequirement(requirement, assertions)
  const mappedAttempts = mappedAttemptsFor(requirement, assertions, input.attempts, input.plans)
  const identity = buildCoverageCellIdentity({
    caseKey: input.caseKey,
    sourceIdentity: input.sourceIdentity,
    revision: input.revision,
    product: input.product,
    context: input.context,
    cutoffAt: input.cutoffAt,
    requirement,
  })
  const planned = classifyPlanned({
    requirement, assertions, plans: input.plans, inventory: input.requirementInventory,
  })
  const executed = classifyExecuted({
    mappedAttempts, mappedAssertions, executionSearch: input.executionSearch, cutoffAt: input.cutoffAt,
  })
  const passing = classifyPassing({ mappedAttempts, cutoffAt: input.cutoffAt })
  return freezeDeep({
    ...identity,
    assertionIds: mappedAssertions.map((row) => row.assertionRef).filter(Boolean),
    attemptIds: orderAttemptIds(mappedAttempts),
    cutoffAt: input.cutoffAt,
    applicability: mappedAttempts[0]?.applicability ?? { status: 'unknown' },
    planned,
    executed,
    passing,
    evidenceIds: evidenceFor(requirement, mappedAssertions, mappedAttempts, input.requirementInventory),
    status: analyticsStatus(planned),
    acquisitionReceiptIds: listed(input.acquisitionReceiptIds),
  })
}

export function buildCoverageCells(input = {}) {
  const inventory = input.requirementInventory
  if (!inventory || inventory.kind !== 'behavioral-requirements') {
    return freezeDeep({ cells: [], assertions: listed(input.assertions), attempts: listed(input.attempts) })
  }
  const requirements = listed(inventory.requirements)
  return freezeDeep({
    cells: requirements.map((requirement) => buildCell(requirement, input)),
    assertions: listed(input.assertions),
    attempts: listed(input.attempts),
  })
}
