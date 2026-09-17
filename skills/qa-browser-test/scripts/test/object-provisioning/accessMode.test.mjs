// Unit coverage for accessMode.mjs — the pure per-scenario access-mode rule
// (S1.1). A scenario is 'mutate' when any step's action or expected text
// matches MUTATING_STEP_PATTERN; otherwise 'read'.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MUTATING_STEP_PATTERN, deriveAccessMode, deriveIsolation, ISOLATION_MODES } from '../../lib/object-provisioning/accessMode.mjs'

const FIXTURE_SCENARIOS = JSON.parse(
  readFileSync(new URL('../fixtures/bcin9446-shared-fixture/scenarios.json', import.meta.url), 'utf8'),
)

const KNOWN_MUTATE_IDS = [
  'scenario-01', 'scenario-06', 'scenario-07', 'scenario-08',
  'scenario-34', 'scenario-35', 'scenario-36', 'scenario-37', 'scenario-38',
  'scenario-39', 'scenario-40', 'scenario-41', 'scenario-42', 'scenario-43',
  'scenario-45', 'scenario-46', 'scenario-47', 'scenario-48', 'scenario-49',
  'scenario-50', 'scenario-51', 'scenario-52',
  'scenario-60', 'scenario-61', 'scenario-62',
  'scenario-64', 'scenario-65', 'scenario-66', 'scenario-67', 'scenario-68',
  'scenario-70', 'scenario-72', 'scenario-76', 'scenario-80', 'scenario-81',
  'scenario-85', 'scenario-86',
]

const scenarioWith = (action, expected = 'ok') => ({ id: 's', steps: [{ action, expected }] })

describe('deriveAccessMode', () => {
  it('deriveAccessMode returns mutate for Save, Save As, save-over, overwrite, rename, delete, certify and set-as-template steps and read for discard and without-saving steps', () => {
    const mutating = [
      'Apply one manipulation, then Save',
      'Choose Save As new report',
      'Trigger save-over via Pause',
      'Confirm the overwrite of the existing name',
      'Rename the report in the folder',
      'Delete the shortcut from My Library',
      'Certify the report from the toolbar',
      'Tick Set as template before saving',
    ]
    for (const action of mutating) expect(deriveAccessMode({ scenario: scenarioWith(action) }), action).toBe('mutate')
    expect(deriveAccessMode({ scenario: scenarioWith('Choose Discard and return to consumption') })).toBe('read')
    expect(deriveAccessMode({ scenario: scenarioWith('Close the editor without saving; changes are dropped') })).toBe('read')
  })

  it('matches the expected text as well as the action', () => {
    expect(deriveAccessMode({ scenario: scenarioWith('Reopen the report', 'the manipulation persists across reopen') })).toBe('mutate')
    expect(deriveAccessMode({ scenario: scenarioWith('Reopen the report', 'grid stays saved with Country In list USA') })).toBe('mutate')
    expect(deriveAccessMode({ scenario: scenarioWith('Reopen the report', 'grid renders the default rows') })).toBe('read')
  })

  it('treats a scenario without steps as read and never mutates its input', () => {
    const scenario = { id: 's', steps: [{ action: 'Delete it', expected: 'gone' }] }
    const before = structuredClone(scenario)
    expect(deriveAccessMode({ scenario: { id: 'empty' } })).toBe('read')
    expect(deriveAccessMode({ scenario: null })).toBe('read')
    expect(deriveAccessMode({ scenario })).toBe('mutate')
    expect(scenario).toEqual(before)
  })

  it('exposes the exact pattern the packet fixes and keeps it stateless', () => {
    expect(MUTATING_STEP_PATTERN.source).toBe(
      '\\b(save(?:d|s)?(?:\\s+as)?|save-over|overwrit(?:e|es|ten)|renam(?:e|ed)|delet(?:e|ed)|certif(?:y|ied)|set as template|subscri(?:be|ption)|persist(?:s|ed)?\\s+(?:across|after)\\s+reopen|stays?\\s+saved)\\b',
    )
    expect(MUTATING_STEP_PATTERN.flags).toBe('i')
    expect(MUTATING_STEP_PATTERN.test('Subscribe to the report')).toBe(true)
    expect(MUTATING_STEP_PATTERN.test('Subscribe to the report')).toBe(true)
  })
})

describe('deriveIsolation', () => {
  it('deriveIsolation honours a declared fixture_isolation and otherwise follows deriveAccessMode', () => {
    const declaredShared = { fixture_isolation: 'shared', steps: [{ action: 'Save the report', expected: 'saved' }] }
    const derivedExclusive = { fixture_isolation: null, steps: [{ action: 'Click Save As', expected: 'new report saved' }] }
    const derivedShared = { fixture_isolation: null, steps: [{ action: 'Open the report', expected: 'grid renders' }] }
    const before = structuredClone(declaredShared)

    expect(deriveIsolation({ scenario: declaredShared })).toEqual({ isolation: 'shared', source: 'declared' })
    expect(deriveIsolation({ scenario: derivedExclusive })).toEqual({ isolation: 'exclusive', source: 'derived' })
    expect(deriveIsolation({ scenario: derivedShared })).toEqual({ isolation: 'shared', source: 'derived' })
    expect(ISOLATION_MODES).toEqual(['exclusive', 'shared'])
    expect(declaredShared).toEqual(before)
  })

  it('deriveAccessMode over the bcin9446 fixture marks exactly the 37 known mutating scenarios', () => {
    const mutateIds = FIXTURE_SCENARIOS
      .filter((scenario) => deriveAccessMode({ scenario }) === 'mutate')
      .map((scenario) => scenario.id)
    expect(mutateIds).toEqual(KNOWN_MUTATE_IDS)
    for (const scenario of FIXTURE_SCENARIOS) {
      expect(scenario.fixture_isolation).toBeNull()
      expect(Array.isArray(scenario.matrix) && scenario.matrix.length >= 1).toBe(true)
    }
  })
})
