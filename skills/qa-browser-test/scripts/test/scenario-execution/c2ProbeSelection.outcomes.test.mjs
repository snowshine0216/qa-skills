import { describe, expect, it } from 'vitest'
import { selectC2Probes } from '../../lib/scenario-execution/c2ProbeSelection.mjs'

describe('selectC2Probes outcome correlation', () => {
  it.each([
    'The user avoids moving the widget from the source panel',
    'The tester does not move the widget from the source panel',
  ])('rejects an actor-prefixed negative relocation: %s', (action) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action }],
    }, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })

  it.each([
    ['Add the widget', 'The add fails'],
    ['Create the widget', 'The create fails'],
    ['Insert the widget', 'The insert fails'],
    ['Edit the widget', 'The edit fails'],
    ['Enable the setting', 'The enable fails'],
    ['Disable the setting', 'The disable fails'],
    ['Set the option', 'The set fails'],
    ['Duplicate the widget', 'The duplicate fails'],
    ['Delete the widget', 'The delete fails'],
    ['Remove the widget', 'The remove fails'],
    ['Rename the widget', 'The rename fails'],
    ['Change the widget', 'The change fails'],
    ['Toggle the setting', 'The toggle fails'],
    ['Configure the widget', 'The configuration fails'],
  ])('rejects an explicitly failed supported mutation: %s', (action, expected_result) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action, expected_result }],
    }, true).undoRedo).toBe(false)
  })

  it.each([
    'The move succeeds, but the export command fails',
    'The widget arrives; an unrelated save action is blocked',
  ])('does not let an unrelated own-item failure erase a move: %s', (expected_result) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{
        action: 'Move the widget from the source panel to the destination',
        expected_result,
      }],
    }, true)).toEqual({
      undoRedo: true,
      residualSweep: true,
      configDialog: false,
    })
  })

  it('rejects a scenario-level unsuccessful relocation state', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action: 'Move the widget from the source panel to the destination' }],
      expected: 'The widget remains in the source panel',
    }, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })

  it('rejects an operation-only unsuccessful relocation state', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      operation: 'Move widget from source panel to destination',
      expected: 'The widget remains in the source panel',
    }, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })

  it.each([
    'image', 'text', 'document', 'dashboard', 'report', 'card', 'container',
  ])('rejects an unsuccessful relocation state for a %s', (object) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{
        action: `Move the ${object} from the source panel`,
        expected_result: `The ${object} remains in the source panel`,
      }],
    }, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })

  it.each(['and', 'while'])(
    'preserves a successful copy when %s joins a later failed move',
    (conjunction) => {
      expect(selectC2Probes({
        mode: 'authoring',
        steps: [
          { action: 'Copy the widget to another page' },
          { action: 'Move the widget from the source panel to the destination' },
        ],
        expected: `The copy succeeds ${conjunction} the move fails`,
      }, true)).toEqual({
        undoRedo: true,
        residualSweep: false,
        configDialog: false,
      })
    },
  )

  it.each([
    [
      { action: 'Open the Properties dialog' },
      { action: 'Verify the configuration surface is unavailable' },
    ],
    [
      { action: 'Open the Settings drawer' },
      { action: 'Verify the config surface is blocked' },
    ],
  ])('correlates a generic unavailable config alias to the selected surface', (...steps) => {
    expect(selectC2Probes({ mode: 'consumption', steps }, true).configDialog).toBe(false)
  })

  it('keeps scenario-level config evidence when an unrelated command is unavailable', () => {
    expect(selectC2Probes({
      mode: 'consumption',
      title: 'Properties dialog survival',
      expected: 'The unrelated Delete command is unavailable',
    }, true).configDialog).toBe(true)
  })

  it('keeps a config surface when an unrelated navigation panel is unavailable', () => {
    expect(selectC2Probes({
      mode: 'consumption',
      steps: [{
        action: 'Open the Properties dialog and verify the unrelated navigation panel is unavailable',
      }],
    }, true).configDialog).toBe(true)
  })

  it.each(['denied', 'rejected'])(
    'rejects a configuration surface whose access is %s',
    (outcome) => {
      expect(selectC2Probes({
        mode: 'consumption',
        steps: [{
          action: 'Open the Settings dialog',
          expected_result: `Access to the Settings dialog is ${outcome}`,
        }],
      }, true).configDialog).toBe(false)
    },
  )
})
