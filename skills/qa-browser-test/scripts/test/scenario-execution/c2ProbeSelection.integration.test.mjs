import { describe, expect, it } from 'vitest'
import {
  hydrateC2CheckSemantics,
  selectC2Probes,
} from '../../lib/scenario-execution/c2ProbeSelection.mjs'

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

  it('does not mistake positive no-error wording for a failed move', () => {
    const scenario = {
      mode: 'authoring',
      steps: [{
        action: 'Move the widget from the source panel to the destination',
        expected_result: 'The move succeeds and no error is shown',
      }],
    }
    expect(selectC2Probes(scenario, true)).toEqual({
      undoRedo: true,
      residualSweep: true,
      configDialog: false,
    })
  })

  it('does not let an unrelated disabled-command assertion erase a successful move', () => {
    const scenario = {
      mode: 'authoring',
      steps: [
        { action: 'Move the widget from the source panel to the destination' },
        { action: 'Verify the export command is disabled' },
      ],
    }
    expect(selectC2Probes(scenario, true)).toEqual({
      undoRedo: true,
      residualSweep: true,
      configDialog: false,
    })
  })

  it.each([
    'Copy Group is available in the menu',
    'Delete button is visible',
    'Save command appears in the toolbar',
    'Duplicate entry exists',
  ])('does not treat a positive affordance state as an executed mutation: %s', (action) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action }],
    }, true).undoRedo).toBe(false)
  })

  it.each([
    'Copy the widget and verify it appears at the destination',
    'Save the dashboard and confirm it appears in Library',
    'Duplicate the selector and ensure the copy exists on the page',
    'Delete the widget and verify the empty state appears',
  ])('keeps an executed mutation when its result appears or exists: %s', (action) => {
    expect(selectC2Probes({
      mode: 'authoring',
      steps: [{ action }],
    }, true).undoRedo).toBe(true)
  })

  it('keeps P1 for a successful copy but rejects P2 for a later failed move', () => {
    const scenario = {
      mode: 'authoring',
      steps: [
        { action: 'Copy the widget to another page', expected_result: 'The copy succeeds' },
        { action: 'Move the widget from the source panel to the destination' },
        { action: 'Verify the move fails and the widget remains in the source panel' },
      ],
    }
    expect(selectC2Probes(scenario, true)).toEqual({
      undoRedo: true,
      residualSweep: false,
      configDialog: false,
    })
  })

  it('rejects P2 when a successful save precedes a failed move', () => {
    const scenario = {
      mode: 'authoring',
      steps: [
        { action: 'Save the dashboard', expected_result: 'The dashboard is saved' },
        { action: 'Move the widget to Chapter 2' },
        { action: 'Verify the widget is not removed from the source chapter' },
      ],
    }
    expect(selectC2Probes(scenario, true)).toEqual({
      undoRedo: true,
      residualSweep: false,
      configDialog: false,
    })
  })

  it('fails closed when an operation-only legacy scenario records failure in its title', () => {
    const scenario = {
      title: 'Move widget fails when permission is missing',
      mode: 'authoring',
      operation: 'Move widget from source panel to destination',
    }
    expect(selectC2Probes(scenario, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })

  it('fails closed for a legacy v2 iteration unit whose manifest has no executable semantics', () => {
    const scenario = {
      id: 'scenario-04--Library-Report--authoring',
      mode: 'authoring',
      setup_steps: [{
        action: 'Open fixture RPT_ColMetricAllDataTypes and drive it to the asserted state',
      }],
      checks: [{ check_id: 'check-integer', dimension: 'metric-data-type-columns', value: 'Integer' }],
    }
    const coverageManifest = {
      coverage_contract_version: 2,
      checks: [{
        check_id: 'check-integer',
        unit_id: scenario.id,
        dimension: 'metric-data-type-columns',
        value: 'Integer',
      }],
    }
    const hydrated = hydrateC2CheckSemantics(scenario, coverageManifest)

    expect(selectC2Probes(hydrated, true)).toEqual({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
    })
  })
})
