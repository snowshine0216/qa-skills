import { describe, it, expect } from 'vitest'
import { deriveSessionName } from '../../lib/browser-session/sessionName.mjs'
import { deriveLaneSessionName, laneSessionNames, DEFAULT_LANES, MAX_LANES, MAX_SESSION_NAME_LENGTH, MAX_SESSION_FEATURE_LENGTH, assertSessionNameFits } from '../../lib/browser-session/sessionName.mjs'

describe('deriveSessionName', () => {
  it('returns qa-<basename> for a typical absolute runDir', () => {
    expect(deriveSessionName('/runs/qa-browser-test/BCIN-2681')).toBe('qa-BCIN-2681')
  })

  it('strips trailing slash before deriving basename', () => {
    expect(deriveSessionName('/runs/qa-browser-test/BCFR-3695/')).toBe('qa-BCFR-3695')
  })

  it('replaces characters illegal in a session name with "-"', () => {
    // playwright-cli session names must be alphanumeric / dash / underscore.
    expect(deriveSessionName('/runs/A B@C')).toBe('qa-A-B-C')
  })

  it('throws when runDir is empty or not a string', () => {
    expect(() => deriveSessionName('')).toThrow(/runDir/)
    expect(() => deriveSessionName(undefined)).toThrow(/runDir/)
  })

  it('throws when basename has no session-safe characters (avoids ambiguous "qa-")', () => {
    expect(() => deriveSessionName('/')).toThrow(/session-safe/)
    expect(() => deriveSessionName('/runs/!@#')).toThrow(/session-safe/)
  })

  // Regression: run-scoping (output/<skill>/<feature>/runs/<runId>/) moved the basename
  // from an 8-12 char feature key to a 25-char run id, so `qa-<basename>` became 28 chars.
  // The socket path is $TMPDIR/pw-<id>/cli/<16hex>-<name>.sock against a 104-byte sun_path
  // cap, leaving ~17 chars for the name — so every session silently half-failed on macOS:
  // `listen EINVAL`, then `list` REPORTS the name while every command answers "not open".
  // Under a `<feature>/runs/<runId>` layout the feature key is the stable, short identity,
  // and the run boundary already forbids two unfinalized runs per feature, so it cannot
  // collide in practice.
  it('derives from the FEATURE KEY, not the run id, under a <feature>/runs/<runId> layout', () => {
    expect(deriveSessionName('/output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533'))
      .toBe('qa-BCIN-8194')
  })

  it('keeps the run-scoped name inside the macOS session-name budget, lane suffix included', () => {
    const base = deriveSessionName('/output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533')
    expect(base.length).toBeLessThanOrEqual(MAX_SESSION_NAME_LENGTH)
    expect(deriveLaneSessionName('/output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533', 5).length)
      .toBeLessThanOrEqual(MAX_SESSION_NAME_LENGTH)
  })

  it('falls back to the basename when the parent is not a runs/ container', () => {
    // A non-run-scoped path (and the scratch-object naming that shares this base) is unchanged.
    expect(deriveSessionName('docs/2026-06-11-run')).toBe('qa-2026-06-11-run')
  })

  it('still throws when the resolved feature segment has no session-safe characters', () => {
    expect(() => deriveSessionName('/output/qa-browser-test/!@#/runs/20260728T100433Z-e4466533'))
      .toThrow(/session-safe/)
  })
})

describe('deriveLaneSessionName', () => {
  it('returns qa-<run>-w<k> for a lane index', () => {
    expect(deriveLaneSessionName('/runs/qa-browser-test/BCED-4819', 1)).toBe('qa-BCED-4819-w1')
    expect(deriveLaneSessionName('/runs/qa-browser-test/BCED-4819', 5)).toBe('qa-BCED-4819-w5')
  })

  it('produces a safe shell token even from a messy run dir', () => {
    expect(deriveLaneSessionName('/runs/A B@C', 2)).toBe('qa-A-B-C-w2')
  })

  it('throws on a non-positive-integer lane index', () => {
    expect(() => deriveLaneSessionName('/runs/r', 0)).toThrow(/lane/)
    expect(() => deriveLaneSessionName('/runs/r', 1.5)).toThrow(/lane/)
  })
})

describe('laneSessionNames', () => {
  it('returns N lane names w1..wN', () => {
    expect(laneSessionNames('/runs/r', 3)).toEqual(['qa-r-w1', 'qa-r-w2', 'qa-r-w3'])
  })

  it('defaults to DEFAULT_LANES (4) when n is missing', () => {
    expect(laneSessionNames('/runs/r')).toHaveLength(DEFAULT_LANES)
    expect(DEFAULT_LANES).toBe(4)
  })

  it('caps at MAX_LANES (5)', () => {
    expect(laneSessionNames('/runs/r', 99)).toHaveLength(MAX_LANES)
    expect(MAX_LANES).toBe(5)
  })

  it('clamps n below 1 up to 1 lane', () => {
    expect(laneSessionNames('/runs/r', 0)).toEqual(['qa-r-w1'])
  })
})

import { scratchPrefix, deriveScratchObjectName } from '../../lib/browser-session/sessionName.mjs'

describe('scratchPrefix', () => {
  it('is qa-<run>-scratch- built on the run session token', () => {
    expect(scratchPrefix('docs/2026-06-11-run')).toBe('qa-2026-06-11-run-scratch-')
  })
})

describe('deriveScratchObjectName', () => {
  it('formats qa-<run>-scratch-<sid>-<gen>-<rand> and starts with scratchPrefix', () => {
    const name = deriveScratchObjectName('docs/2026-06-11-run', 'c8p1-move', 2, 'ab12')
    expect(name).toBe('qa-2026-06-11-run-scratch-c8p1-move-2-ab12')
    expect(name.startsWith(scratchPrefix('docs/2026-06-11-run'))).toBe(true)
  })
  it('sanitizes scenario id + rand to shell-safe tokens', () => {
    const name = deriveScratchObjectName('docs/run', 'c8 p1/move!', 1, 'A/b 2')
    expect(name).toMatch(/^qa-run-scratch-[A-Za-z0-9_-]+-1-[A-Za-z0-9_-]+$/)
  })
  it('rejects a non-positive-integer generation', () => {
    expect(() => deriveScratchObjectName('docs/run', 'c1', 0, 'x')).toThrow(/generation/)
  })
  it('rejects a scenarioId that sanitizes to empty (no malformed double-dash name)', () => {
    // Guard parity with deriveSessionName: distinct all-symbol ids must not collide on `qa-run-scratch--1-…`.
    expect(() => deriveScratchObjectName('docs/run', '!!!', 1, 'ab')).toThrow(/name-safe/)
  })
  it('rejects a rand that sanitizes to empty', () => {
    expect(() => deriveScratchObjectName('docs/run', 'c1', 1, '   ')).toThrow(/name-safe/)
  })
})

// The budget was DECLARED (MAX_SESSION_NAME_LENGTH) and documented in
// interaction-skills/named-session.md for two passes without a single call site checking it,
// and the one assertion above covers a fixture that happens to fit. Measured end-to-end on
// 2026-07-30: a run dir named `lane-probe-run` yields `qa-lane-probe-run-w1` (20 chars), and
// two real qa-scenario-executors dispatched on it both got `listen EINVAL` from `open`, both
// saw `playwright-cli list` report `status: open` anyway, and both burned their whole budget
// answering "is not open". These pin the enforcement, not the constant.
describe('assertSessionNameFits', () => {
  it('accepts a name at exactly the budget', () => {
    const name = 'q'.repeat(MAX_SESSION_NAME_LENGTH)
    expect(() => assertSessionNameFits(name, 'test')).not.toThrow()
  })

  it('refuses a name one char over the budget, naming the length, the budget and the caller', () => {
    const name = 'q'.repeat(MAX_SESSION_NAME_LENGTH + 1)
    expect(() => assertSessionNameFits(name, 'buildSessionBootstrapBlock')).toThrow(
      new RegExp(`buildSessionBootstrapBlock.+${name}.+${MAX_SESSION_NAME_LENGTH + 1}.+${MAX_SESSION_NAME_LENGTH}`, 's'),
    )
  })

  it('tells the caller what to shorten — the run dir feature segment, with its own budget', () => {
    expect(() => assertSessionNameFits('qa-lane-probe-run-w1', 'x'))
      .toThrow(new RegExp(`feature segment.+${MAX_SESSION_FEATURE_LENGTH}`, 's'))
  })

  it('says WHY it refuses rather than shortening — the failure is silent, not loud', () => {
    // A truncating fix would have to stay unique across lanes AND concurrent features on
    // 11 characters; refusing keeps one name shape that the prompt, the manifest env,
    // run.json.pw_session_name, scratchPrefix GC and the liveness grep all agree on.
    const message = (() => { try { assertSessionNameFits('qa-lane-probe-run-w1', 'x') } catch (e) { return e.message } })()
    expect(message).toMatch(/list/)
    expect(message).toMatch(/EINVAL|never binds|socket/i)
  })

  it('refuses a non-string rather than passing it through', () => {
    expect(() => assertSessionNameFits(undefined, 'x')).toThrow(/must be a string/)
  })

  it('MAX_SESSION_FEATURE_LENGTH leaves room for `qa-` and the widest lane suffix', () => {
    // The base name fitting is NOT enough: `qa-lane-probe-run` is exactly 17 and every one of
    // its lanes is 20. The feature budget is what a caller can act on.
    expect(MAX_SESSION_FEATURE_LENGTH).toBe(MAX_SESSION_NAME_LENGTH - 'qa-'.length - `-w${MAX_LANES}`.length)
    const widest = deriveLaneSessionName(`/output/${'f'.repeat(MAX_SESSION_FEATURE_LENGTH)}`, MAX_LANES)
    expect(widest.length).toBe(MAX_SESSION_NAME_LENGTH)
    expect(() => assertSessionNameFits(widest, 'x')).not.toThrow()
  })
})
