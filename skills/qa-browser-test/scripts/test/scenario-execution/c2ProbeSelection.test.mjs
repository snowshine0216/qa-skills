import { describe, expect, it } from 'vitest'
import {
  scenarioHasConfigSurface,
  scenarioIsAuthoring,
  scenarioMutates,
  scenarioRelocatesOrDeletesFromSource,
  selectC2Probes,
} from '../../lib/scenario-execution/c2ProbeSelection.mjs'

describe('scenarioMutates', () => {
  it.each([
    [{ operation: 'Copy Group' }, true],
    [{ steps: [{ action: 'Delete the selector from the dashboard' }] }, true],
    [{ steps: [{ action: 'Open the group-header kebab ▸ **Move to** ▸ **New Page** for the group' }] }, true],
    [{ steps: [{ action: 'Change the option to disabled' }] }, true],
    [{ steps: [{ action: 'Change the option, but it is unavailable' }] }, false],
    [{ steps: [{ action: 'Verify the dashboard renders' }] }, false],
    [{ steps: [{ action: 'Move to the next page of results' }] }, false],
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
  ])('requires an explicit authoring surface', (scenario, expected) => {
    expect(scenarioIsAuthoring(scenario)).toBe(expected)
  })
})

describe('scenarioRelocatesOrDeletesFromSource', () => {
  it.each([
    [{ steps: [{ action: 'Move the widget from the source panel to the destination chapter' }] }, true],
    [{ steps: [{ action: 'Delete the selector from the original container' }] }, true],
    [{ steps: [{ action: 'Move to the next page of results' }] }, false],
    [{ operation: 'Move', steps: [{ action: 'Move the widget to Chapter 2' }] }, false],
    [{ steps: [{ action: 'Delete the search text and submit' }] }, false],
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
    [{ title: 'Configuration panel survives copy' }, true],
    [{ expected: 'The default setting persists after reload' }, false],
    [{ title: 'Configured dashboard renders in consumption mode' }, false],
  ])('requires a genuine configuration/properties/settings surface', (scenario, expected) => {
    expect(scenarioHasConfigSurface(scenario)).toBe(expected)
  })
})

describe('selectC2Probes', () => {
  it('keeps all probes off when the run-level C2 decision is off', () => {
    const scenario = {
      mode: 'authoring',
      steps: [{ action: 'Move a widget from the source panel, then open its Properties dialog' }],
    }
    expect(selectC2Probes(scenario, false)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })

  it('selects each probe independently when the run is explicitly opted in', () => {
    const authoringMutation = {
      mode: 'authoring',
      steps: [{ action: 'Format the grid' }],
    }
    const sourceRelocation = {
      mode: 'consumption',
      steps: [{ action: 'Move the widget from the source panel to the destination chapter' }],
    }
    const configurationSurface = {
      mode: 'consumption',
      steps: [{ action: 'Open the widget Settings dialog' }],
    }

    expect(selectC2Probes(authoringMutation, true)).toEqual({
      undoRedo: true,
      residualSweep: false,
      configDialog: false,
    })
    expect(selectC2Probes(sourceRelocation, true)).toEqual({
      undoRedo: false,
      residualSweep: true,
      configDialog: false,
    })
    expect(selectC2Probes(configurationSurface, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: true,
    })
  })

  it('selects P1 and P2 together for the Markdown-formatted BCED move flow', () => {
    const scenario = {
      mode: 'authoring',
      steps: [
        { action: 'Open the group-header kebab ▸ **Move to** ▸ **New Page** for the group' },
        { action: 'Verify the group is removed from the source and appears at the destination' },
      ],
    }
    expect(selectC2Probes(scenario, true)).toEqual({
      undoRedo: true,
      residualSweep: true,
      configDialog: false,
    })
  })
})
