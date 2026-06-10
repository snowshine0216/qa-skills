// skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
import { describe, it, expect } from 'vitest'
import { buildEditorOpenCommands, buildSaveAsProbeCommands, decidePreflightOutcome } from '../lib/lanePreflight.mjs'

describe('buildEditorOpenCommands', () => {
  it('builds one open-on-/edit command per lane session', () => {
    const cmds = buildEditorOpenCommands(['qa-r-w1', 'qa-r-w2'], 'https://h/app/edit')
    expect(cmds).toEqual([
      ['playwright-cli', '-s=qa-r-w1', 'open', 'https://h/app/edit'],
      ['playwright-cli', '-s=qa-r-w2', 'open', 'https://h/app/edit'],
    ])
  })
})

describe('buildSaveAsProbeCommands', () => {
  it('builds exactly 2 concurrent scratch Save-As probe commands on the first 2 lanes', () => {
    const cmds = buildSaveAsProbeCommands(['qa-r-w1', 'qa-r-w2', 'qa-r-w3'])
    expect(cmds).toHaveLength(2)
    expect(cmds[0][1]).toBe('-s=qa-r-w1')
    expect(cmds[1][1]).toBe('-s=qa-r-w2')
  })
})

describe('decidePreflightOutcome', () => {
  it('full pass: N lanes confirmed + Save-As ok -> requested lanes, persistence probe enabled', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 4, saveAsConfirmed: 2 })
    expect(out).toEqual({ lanes: 4, persistenceProbeEnabled: true, degraded: false, reason: null })
  })

  it('fewer editors than requested -> falls back to the confirmed count, reported', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 2, saveAsConfirmed: 2 })
    expect(out.lanes).toBe(2)
    expect(out.degraded).toBe(true)
    expect(out.reason).toMatch(/editor/)
  })

  it('zero editors confirmed -> serial (1 lane), reported', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 0, saveAsConfirmed: 0 })
    expect(out.lanes).toBe(1)
    expect(out.degraded).toBe(true)
  })

  it('Save-As fails -> persistence probe disabled, lanes unaffected, reported', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 4, saveAsConfirmed: 0 })
    expect(out.lanes).toBe(4)
    expect(out.persistenceProbeEnabled).toBe(false)
    expect(out.degraded).toBe(true)
    expect(out.reason).toMatch(/Save-As/)
  })
})
