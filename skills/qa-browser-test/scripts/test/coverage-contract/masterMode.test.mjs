import { describe, it, expect } from 'vitest'
import { selectMasterMode } from '../../lib/coverage-contract/masterMode.mjs'

describe('selectMasterMode', () => {
  it('selects authoring when the scenario declares a browser authoring row', () => {
    const scenario = {
      id: 'scenario-01',
      matrix: [
        { surface: 'Library-Report', mode: 'authoring' },
        { surface: 'Library-Report', mode: 'consumption' },
      ],
    }
    expect(selectMasterMode(scenario, {})).toEqual({ mode: 'authoring', reason: 'declared authoring' })
  })

  it('selects the available browser consumption mode when no authoring row is declared', () => {
    const scenario = {
      id: 'scenario-02',
      matrix: [{ surface: 'Library-Report', mode: 'consumption' }],
    }
    expect(selectMasterMode(scenario, {})).toEqual({ mode: 'consumption', reason: 'available browser consumption mode' })
  })

  it('a policy.overrides[sourceId] wins with its persisted reason', () => {
    const scenario = {
      id: 'scenario-01',
      matrix: [
        { surface: 'Library-Report', mode: 'authoring' },
        { surface: 'Library-Report', mode: 'consumption' },
      ],
    }
    const policy = { overrides: { 'scenario-01': { mode: 'consumption', reason: 'operator' } } }
    expect(selectMasterMode(scenario, policy)).toEqual({ mode: 'consumption', reason: 'operator' })
  })

  it('ignores non-browser authoring rows (Workstation) when selecting master mode', () => {
    const scenario = {
      id: 'scenario-03',
      matrix: [
        { surface: 'Workstation-Report', mode: 'authoring' },
        { surface: 'Library-Report', mode: 'consumption' },
      ],
    }
    expect(selectMasterMode(scenario, {})).toEqual({ mode: 'consumption', reason: 'available browser consumption mode' })
  })

  it('returns a null mode with a reason when no browser matrix rows are declared', () => {
    const scenario = { id: 'scenario-04', matrix: [] }
    expect(selectMasterMode(scenario, {})).toEqual({ mode: null, reason: 'no browser matrix rows declared' })
  })

  it('defaults policy to {} when omitted', () => {
    const scenario = { id: 'scenario-01', matrix: [{ surface: 'Library-Report', mode: 'authoring' }] }
    expect(selectMasterMode(scenario)).toEqual({ mode: 'authoring', reason: 'declared authoring' })
  })
})
