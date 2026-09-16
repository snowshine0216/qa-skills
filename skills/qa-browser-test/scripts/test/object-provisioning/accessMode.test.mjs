// Unit coverage for accessMode.mjs — the pure per-scenario access-mode rule
// (S1.1). A scenario is 'mutate' when any step's action or expected text
// matches MUTATING_STEP_PATTERN; otherwise 'read'.
import { describe, expect, it } from 'vitest'
import { MUTATING_STEP_PATTERN, deriveAccessMode } from '../../lib/object-provisioning/accessMode.mjs'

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
