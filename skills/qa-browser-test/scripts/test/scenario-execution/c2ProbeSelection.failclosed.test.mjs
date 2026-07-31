import { describe, expect, it } from 'vitest'
import { selectC2Probes } from '../../lib/scenario-execution/c2ProbeSelection.mjs'

describe('selectC2Probes fail-closed outcome grammar', () => {
  it.each([
    ['Add the widget', 'Adding the widget fails'],
    ['Create the report', 'Creating the report fails'],
    ['Insert the filter', 'Inserting the filter fails'],
    ['Move the widget from the source panel', 'Moving the widget fails'],
    ['Copy the widget', 'Copying the widget fails'],
    ['Delete the widget', 'Deleting the widget fails'],
    ['Edit the dashboard', 'Editing the dashboard fails'],
    ['Save the report', 'Saving the report fails'],
    ['Rename the report', 'Renaming the report fails'],
    ['Toggle the option', 'Toggling the option fails'],
  ])('rejects a gerund-form failed mutation: %s', (action, expected_result) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action, expected_result }],
    }, true).undoRedo).toBe(false)
  })

  it.each([
    'The destination is unchanged; the operation failed',
    'The widget remains in place; an error is shown',
    'Nothing changes; the action is rejected',
  ])('rejects a generic multi-clause own failure: %s', (expected_result) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{
        action: 'Move the widget from the source panel to the destination',
        expected_result,
      }],
    }, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })

  it.each([
    'The dialog opens, but saving changes is denied',
    'The dialog opens; cannot save',
    'Verify saving changes fails',
    'The save fails',
    'Saving returns an error',
    'The changes are not saved',
  ])('rejects a config surface whose save is unavailable: %s', (expected_result) => {
    expect(selectC2Probes({
      mode: 'consumption',
      steps: [{
        action: 'Open the Properties dialog',
        expected_result,
      }],
    }, true).configDialog).toBe(false)
  })
})
