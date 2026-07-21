// skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
import { describe, it, expect } from 'vitest'
import {
  buildEditorOpenCommands, buildSaveAsProbeCommands, decidePreflightOutcome, buildScratchGcCommands,
  laneCredEnvVars, buildLaneAuthBlock, buildEnsureLanesAuthedBlock, isLoginPageBlock,
} from '../../lib/browser-session/lanePreflight.mjs'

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

describe('buildScratchGcCommands', () => {
  it('builds a prefix-scoped scratch GC command carrying the qa-<run>-scratch- prefix', () => {
    const cmds = buildScratchGcCommands('docs/2026-06-11-run')
    expect(Array.isArray(cmds)).toBe(true)
    expect(cmds.length).toBeGreaterThanOrEqual(1)
    const flat = cmds.flat().join(' ')
    expect(flat).toContain('playwright-cli')
    expect(flat).toContain('qa-2026-06-11-run-scratch-')   // prefix-scoped: never bare qa- or a lane name
    expect(flat).not.toMatch(/-w\d/)                        // must not target lane sessions
  })
})

// ── Workstream B (#2/#3): per-lane auth + liveness ──────────────────────────
describe('laneCredEnvVars', () => {
  it('maps a 1-based lane index to its distinct QA_LANE_<k>_USER/PASS env var names', () => {
    expect(laneCredEnvVars(1)).toEqual({ userVar: 'QA_LANE_1_USER', passVar: 'QA_LANE_1_PASS' })
    expect(laneCredEnvVars(3)).toEqual({ userVar: 'QA_LANE_3_USER', passVar: 'QA_LANE_3_PASS' })
  })
  it('throws on a non-positive-integer index', () => {
    expect(() => laneCredEnvVars(0)).toThrow(/positive integer/)
    expect(() => laneCredEnvVars(1.5)).toThrow(/positive integer/)
  })
})

describe('buildLaneAuthBlock (#2 — pre-authenticate each lane as its own account)', () => {
  const lanes = ['qa-r-w1', 'qa-r-w2']
  const block = buildLaneAuthBlock(lanes, { appUrl: 'https://h/app', headless: true })

  it('authenticates each distinct lane session with its own lane-scoped credentials', () => {
    expect(block).toContain('qa-r-w1')
    expect(block).toContain('qa-r-w2')
    // lane 1 uses QA_LANE_1_*, lane 2 uses QA_LANE_2_* — distinct accounts, not one shared user
    expect(block).toContain('QA_LANE_1_USER')
    expect(block).toContain('QA_LANE_1_PASS')
    expect(block).toContain('QA_LANE_2_USER')
    expect(block).toContain('QA_LANE_2_PASS')
  })

  it('falls back to the shared default account when a lane has no dedicated credentials', () => {
    expect(block).toContain('QA_LIBRARY_DEFAULT_USER')
    expect(block).toContain('QA_LIBRARY_DEFAULT_PASS')
  })

  it('detects a login page and navigates to the app url before logging in', () => {
    expect(block).toContain('https://h/app')
    expect(block).toMatch(/input\[type=password\]/)
  })
})

describe('buildEnsureLanesAuthedBlock (#3 — hard nav before reading href)', () => {
  const block = buildEnsureLanesAuthedBlock(['qa-r-w1'], { appUrl: 'https://h/app', headless: true })

  it('forces a hard goto BEFORE reading location.href (never trusts a cached href)', () => {
    const gotoIdx = block.indexOf('goto')
    const hrefIdx = block.indexOf('location.href')
    expect(gotoIdx).toBeGreaterThanOrEqual(0)
    expect(hrefIdx).toBeGreaterThanOrEqual(0)
    expect(gotoIdx).toBeLessThan(hrefIdx)
  })

  it('re-logs-in a lane that landed on the login page', () => {
    expect(block).toMatch(/loginPage|auth\/ui/)
    expect(block).toContain('input[type=password]')
  })
})

describe('isLoginPageBlock (#3 — auto-reset idle-lapse blocks)', () => {
  it('is true for a BLOCKED result whose error signature is a login-page lapse', () => {
    expect(isLoginPageBlock({ status: 'blocked', errors: [{ message: 'landed on /auth/ui/loginPage' }] })).toBe(true)
    expect(isLoginPageBlock({ status: 'blocked', evidence: 'session expired — bounced to login page' })).toBe(true)
  })
  it('is false for a genuine product BLOCKED (no login signature)', () => {
    expect(isLoginPageBlock({ status: 'blocked', errors: [{ message: 'element not found: .ag-root' }] })).toBe(false)
  })
  it('is false for a non-blocked result even if it mentions login', () => {
    expect(isLoginPageBlock({ status: 'pass', evidence: 'login page dismissed' })).toBe(false)
  })
})
