// skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
import { describe, it, expect } from 'vitest'
import * as lanePreflight from '../../lib/browser-session/lanePreflight.mjs'
import {
  decidePreflightOutcome, buildScratchGcCommands,
  laneCredEnvVars, isLoginPageBlock,
} from '../../lib/browser-session/lanePreflight.mjs'

// `buildEditorOpenCommands` / `buildSaveAsProbeCommands` emitted `playwright-cli -s=<lane> open`
// argv for the ORCHESTRATOR to paste at Stage 5.5 — one step BEFORE `ensure-lanes-authed`, the
// only thing that refuses an over-budget session name. So a long-named run got its lane browsers
// opened in the silent half-failed state (listen EINVAL, `list` still reporting status:open) one
// step earlier than the guard sat. They are RETIRED rather than guarded: `ensureLanesAuthed`
// already opens every one of those same lane sessions in CODE — `authenticateLane` runs
// `list` / `open` / `goto` per lane — with the names coming from `buildAuthPlan` ->
// `laneTargetSession` -> `assertSessionNameFits`, which refuses the WHOLE plan before the first
// CLI call. Guarding the retired hand-open would have been a second way to open the same
// browsers; deleting it makes step 2 the first and only thing that opens a lane, so every lane
// open is behind the one budget check by construction. Same disposition, and the same evidence,
// as Task 9's buildLaneAuthBlock/buildEnsureLanesAuthedBlock and the eighth pass's
// attemptScreenshotsDir. Mirrors unitContainer.test.mjs's retirement guard.
describe('retired Stage-5.5 hand-open builders', () => {
  it('exports neither builder — ensure-lanes-authed opens the lanes, behind the budget guard', () => {
    expect(lanePreflight.buildEditorOpenCommands).toBeUndefined()
    expect(lanePreflight.buildSaveAsProbeCommands).toBeUndefined()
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

// buildLaneAuthBlock / buildEnsureLanesAuthedBlock (the prompt-text bash builders, including
// laneLoginStanza's SILENT per-lane fallback to the shared QA_LIBRARY_DEFAULT_USER account)
// are RETIRED (Task 9, checklist 3, A6) — no production caller ever invoked them (grep
// confirmed: only this test file and stale prose referenced them by name), and their real
// logic is now the `ensure-lanes-authed` I/O verb (`ensureLanesAuthed.mjs` +
// `resolveLaneAccounts` in `laneAuth.mjs`, covered by `ensureLanesAuthed.test.mjs` /
// `laneAuth.test.mjs`), which fails LOUD instead of silently sharing one account across
// parallel lanes.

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
