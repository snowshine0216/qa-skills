import { describe, expect, it } from 'vitest'
import {
  scenarioHasConfigSurface,
  scenarioIsAuthoring,
  scenarioMutates,
  scenarioRelocatesOrDeletesFromSource,
} from '../../lib/scenario-execution/c2ProbeSelection.mjs'

describe('scenarioMutates', () => {
  it.each([
    [{ operation: 'Copy Group' }, true],
    [{ operation: 'Toggle' }, true],
    [{ steps: [{ action: 'Delete the selector from the dashboard' }] }, true],
    [{ steps: [{ action: 'Open the group-header kebab ▸ **Move to** ▸ **New Page** for the group' }] }, true],
    [{ steps: [{ action: 'Change the option to disabled' }] }, true],
    [{ steps: [{ action: 'Change the option, but it is unavailable' }] }, false],
    [{ steps: [{ action: 'Verify the dashboard renders' }] }, false],
    [{ steps: [{ action: 'Move to the next page of results' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Copy Group is absent from the context menu' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Delete is disabled for this widget' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Save is unavailable' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Copy Group remains unavailable' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Copy Group unavailable' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Delete disabled' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Save unavailable' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Duplicate absent' }] }, false],
    [{ mode: 'authoring', steps: [{ action: 'Copy Group should be absent' }] }, false],
    [{
      mode: 'authoring',
      steps: [{
        action: 'Right-click the navigation selector and inspect the context menu for the absence of "Duplicate"',
      }],
    }, false],
    [{
      mode: 'authoring',
      steps: [{
        action: 'Right-click any in-group unit within the VF configuration surface and confirm "Copy Group" is absent',
      }],
    }, false],
    [{
      steps: [
        { action: 'Open the dashboard in design mode' },
        {
          action: 'Trigger the destination picker from "Copy Group", then trigger it from a standalone visualization Copy To, and compare layout and wording',
        },
      ],
    }, false],
    [{
      operation: 'Copy Group',
      steps: [
        { action: 'Right-click the standalone visualization' },
        { action: 'Verify Copy Group is absent from the context menu' },
      ],
    }, false],
    [{
      steps: [
        { action: 'Open the dossier in Edit (authoring) mode' },
        { action: 'Open the Format properties panel' },
        { action: 'Attempt to change the display style and verify the option is unavailable' },
      ],
    }, false],
    [{
      mode: 'authoring',
      steps: [{
        action: 'Move the widget from the source panel to the destination',
        expected_result: 'The move fails and the widget remains in the source panel',
      }],
    }, false],
    [{
      mode: 'authoring',
      expected: 'The move fails and the widget remains in the source panel',
      steps: [{ action: 'Move the widget from the source panel to the destination' }],
    }, false],
    [{
      mode: 'authoring',
      steps: [
        { action: 'Move the widget from the source panel to the destination' },
        { action: 'Verify the move fails and the widget remains in the source panel' },
      ],
    }, false],
    [{
      mode: 'authoring',
      steps: [{
        action: 'Move the widget from the source panel to the destination',
        expected_result: 'An error is shown and the widget remains in the source panel',
      }],
    }, false],
    [{
      id: 'scenario-01--Library-Report--authoring',
      setup_steps: [{ action: 'Rename the report and save it' }],
      checks: [{ check_id: 'check-01', status: 'pending' }],
    }, true],
  ])('classifies mutation intent without treating pagination as authoring', (scenario, expected) => {
    expect(scenarioMutates(scenario)).toBe(expected)
  })
})

describe('scenarioIsAuthoring', () => {
  it.each([
    [{ mode: 'authoring' }, true],
    [{ mode: ' Authoring ' }, true],
    [{ id: 'scenario-01--Library-Dashboard--authoring' }, true],
    [{ setup_steps: [{ action: 'Open the dashboard in edit mode' }] }, true],
    [{ steps: [{ action: 'Open the report editor' }] }, true],
    [{ mode: 'consumption', title: 'View the configured dashboard' }, false],
    [{ mode: 'consumption', title: 'Dashboard editor renders the report' }, false],
  ])('requires an explicit authoring surface', (scenario, expected) => {
    expect(scenarioIsAuthoring(scenario)).toBe(expected)
  })
})

describe('scenarioRelocatesOrDeletesFromSource', () => {
  it.each([
    [{ steps: [{ action: 'Move the widget from the source panel to the destination chapter' }] }, true],
    [{ steps: [{ action: 'Move the filter from the source panel to the destination chapter' }] }, true],
    [{ steps: [{ action: 'Move the widget from the dashboard to the report' }] }, true],
    [{ steps: [{ action: 'Delete the selector from the original container' }] }, true],
    [{ steps: [{ action: 'Move to the next page of results' }] }, false],
    [{ operation: 'Move', steps: [{ action: 'Move the widget to Chapter 2' }] }, false],
    [{ steps: [{ action: 'Delete the search text and submit' }] }, false],
    [{
      steps: [{ action: 'Verify the widget is not removed from the source panel' }],
    }, false],
    [{
      steps: [{ action: 'Attempt to move the widget from the source panel, but the command is disabled' }],
    }, false],
    [{
      steps: [{
        action: 'Move the widget from the source panel to the destination',
        expected_result: 'The move fails and the widget remains in the source panel',
      }],
    }, false],
    [{
      expected: 'The move fails and the widget remains in the source panel',
      steps: [{ action: 'Move the widget from the source panel to the destination' }],
    }, false],
    [{
      steps: [
        { action: 'Move the widget from the source panel to the destination' },
        { action: 'Verify an error is shown and the move fails' },
      ],
    }, false],
    [{
      steps: [
        { action: 'Move the widget to Chapter 2' },
        { action: 'Verify the widget is not removed from the source panel' },
      ],
    }, false],
    [{
      steps: [
        { action: 'Open the group-header kebab and choose Move to New Page' },
        { action: 'Verify the group is removed from the source and appears at the destination' },
      ],
    }, true],
    [{
      id: 'scenario-01--Library-Dashboard--authoring',
      setup_steps: [
        { action: 'Choose Move to New Page for the group' },
        { action: 'Verify it is removed from the source' },
      ],
      checks: [{ check_id: 'check-01', status: 'pending' }],
    }, true],
    [{
      steps: [
        { action: 'Move to the next page of results' },
        { action: 'Inspect the widget' },
        { action: 'Navigate from the folder to the dashboard' },
      ],
    }, false],
  ])('requires relocation/deletion from a named source container', (scenario, expected) => {
    expect(scenarioRelocatesOrDeletesFromSource(scenario)).toBe(expected)
  })
})

describe('scenarioHasConfigSurface', () => {
  it.each([
    [{ steps: [{ action: 'Open the widget Properties dialog and save it' }] }, true],
    [{
      checks: [{
        action: 'Save the widget',
        expected: 'The Settings dialog remains open after the failed save',
      }],
    }, true],
    [{ title: 'Configuration panel survives copy' }, true],
    [{ expected: 'The default setting persists after reload' }, false],
    [{ title: 'Configured dashboard renders in consumption mode' }, false],
  ])('requires a genuine configuration/properties/settings surface', (scenario, expected) => {
    expect(scenarioHasConfigSurface(scenario)).toBe(expected)
  })
})
