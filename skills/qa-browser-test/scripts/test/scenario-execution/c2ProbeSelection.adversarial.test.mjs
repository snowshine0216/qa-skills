import { describe, expect, it } from 'vitest'
import { selectC2Probes } from '../../lib/scenario-execution/c2ProbeSelection.mjs'

describe('selectC2Probes adversarial boundaries', () => {
  it.each([
    'Without moving the widget from the source panel, inspect the destination',
    'Avoid moving the widget from the source panel to the destination',
    'Instead of moving the widget from the source panel, compare both panels',
  ])('rejects a negated relocation prefix: %s', (action) => {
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
    ['Move the widget from the source panel', 'The widget remains in the source panel'],
    ['Drag the widget from the source panel', 'The drag has no effect and the widget stays in the source panel'],
  ])('rejects an unsuccessful relocation state: %s', (action, expected_result) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action, expected_result }],
    }, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })
  it.each([
    'The move is rejected and the widget remains in the source panel',
    'Permission is denied and the widget remains in the source panel',
    'The move is blocked and the widget remains in the source panel',
    'The move does not succeed and the widget remains in the source panel',
  ])('fails closed for unsuccessful relocation wording: %s', (expected_result) => {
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
  it('fails closed when a drag action is followed by a failed-drag assertion', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [
        { action: 'Drag the widget from the source panel to the destination' },
        { action: 'Verify the drag fails and the widget remains in the source panel' },
      ],
    }, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })
  it('does not treat removing formatting as deleting a source object', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action: 'Remove formatting from the dashboard widget' }],
    }, true).residualSweep).toBe(false)
  })
  it('does not treat possessive formatting removal as deleting a source object', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action: "Remove the widget's formatting from the source dashboard" }],
    }, true).residualSweep).toBe(false)
  })
  it.each([
    'Do not move the widget from the source panel while inspecting the destination',
    'Remove the widget formatting from the source dashboard',
  ])('does not treat a non-relocation instruction as source relocation: %s', (action) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action }],
    }, true).residualSweep).toBe(false)
  })

  it.each([
    'Drag the widget from the source panel to the destination chapter',
    'The user drags the widget from the source panel to the destination chapter',
    'In authoring mode, move the widget from the source panel to the destination chapter',
    'Use the context menu to move the widget from the source panel to the destination chapter',
    'Using drag-and-drop, move the widget from the source panel to the destination chapter',
    'From the source panel, move the widget to the destination chapter',
  ])('recognizes a genuine source relocation: %s', (action) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action }],
    }, true)).toEqual({
      undoRedo: true,
      residualSweep: true,
      configDialog: false,
    })
  })

  it('does not select P3 for an explicitly absent configuration surface', () => {
    expect(selectC2Probes({
      mode: 'consumption',
      steps: [{ action: 'Verify the Properties dialog is absent for a read-only user' }],
    }, true).configDialog).toBe(false)
  })

  it('does not select P3 when the configuration surface is unavailable in expected_result', () => {
    expect(selectC2Probes({
      mode: 'consumption',
      steps: [{
        action: 'Open the Properties dialog',
        expected_result: 'The dialog is unavailable for a read-only user',
      }],
    }, true).configDialog).toBe(false)
  })

  it('does not select P3 when the next assertion says the surface is unavailable', () => {
    expect(selectC2Probes({
      mode: 'consumption',
      steps: [
        { action: 'Open the Properties dialog' },
        { action: 'Verify the dialog is unavailable for a read-only user' },
      ],
    }, true).configDialog).toBe(false)
  })

  it.each([
    { steps: [{ action: 'Verify no Properties dialog is available' }] },
    {
      steps: [{
        action: 'Open the Properties dialog',
        expected_result: 'Opening the dialog is blocked',
      }],
    },
  ])('rejects another unavailable configuration-surface shape', (scenario) => {
    expect(selectC2Probes({ mode: 'consumption', ...scenario }, true).configDialog).toBe(false)
  })

  it('does not let an unrelated unavailable option erase a real config surface', () => {
    expect(selectC2Probes({
      mode: 'consumption',
      steps: [
        { action: 'Open the Properties dialog' },
        { action: 'Verify the export option is unavailable' },
      ],
    }, true).configDialog).toBe(true)
  })

  it('does not let a different unavailable surface erase a real config surface', () => {
    expect(selectC2Probes({
      mode: 'consumption',
      steps: [
        { action: 'Open the Properties dialog' },
        { action: 'Verify the unrelated Settings panel is unavailable' },
      ],
    }, true).configDialog).toBe(true)
  })

  it('keeps a successful copy when scenario-level expected says a later move fails', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [
        { action: 'Copy the widget to another page' },
        { action: 'Move the widget from the source panel to the destination' },
      ],
      expected: 'The copy succeeds, but the move fails and the widget remains in the source panel',
    }, true)).toEqual({
      undoRedo: true,
      residualSweep: false,
      configDialog: false,
    })
  })

  it('does not mistake a qualified no-error outcome for a failed move', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{
        action: 'Move the widget from the source panel to the destination',
        expected_result: 'The move succeeds and no JavaScript error is shown',
      }],
    }, true)).toEqual({
      undoRedo: true,
      residualSweep: true,
      configDialog: false,
    })
  })

  it('does not join a step with a logically earlier setup assertion', () => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action: 'Move the widget to Chapter 2' }],
      setup_steps: [{ action: 'Verify the widget is removed from the source panel' }],
    }, true).residualSweep).toBe(false)
  })
})
