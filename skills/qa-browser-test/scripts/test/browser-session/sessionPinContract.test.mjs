// The prompt a dispatched unit reads and the manifest env it is nominally launched with must
// name the SAME playwright-cli session — and the prompt must name it as a LITERAL, because a
// Claude-dispatched subagent receives no env at all.
//
// Measured on two real qa-scenario-executor dispatches (2026-07-30, fourth pass):
// `printenv QA_BROWSER_PW_SESSION` printed nothing and exited 1 on the FIRST Bash call and
// again on a separate later one. SKILL.md's dispatch contract forwards `task` verbatim and the
// Agent tool takes no env, so `requests[].dispatch.env` has no channel to the subagent. The
// bootstrap block opened with `: "${QA_BROWSER_PW_SESSION:?…}"`, which aborted the unit before
// any browser action; both executors improvised a session name of their own.
//
// The tempting one-line fix — `: "${QA_BROWSER_PW_SESSION:=<derived>}"` — is WRONG. Defaulting
// to the base session name is exactly the BCIN-8171 lane-corruption path SKILL.md closes by
// killing the base session before fan-out (Stage 6 Parallel Dispatch, step 2). The session name
// is a PER-LANE value, so it is threaded from the dispatch path instead.

import { describe, it, expect } from 'vitest'
import { buildSessionBootstrapBlock } from '../../lib/browser-session/sessionBootstrap.mjs'
import {
  deriveSessionName, deriveLaneSessionName, unitSessionName, assertPromptSessionMatches,
} from '../../lib/browser-session/sessionName.mjs'
import {
  buildScenarioPrompt, buildScenarioManifest, buildScenarioBatchManifest,
} from '../../lib/scenario-execution/scenarioRunner.mjs'

const SC = { id: 'scenario-01', title: 'login', priority: 'P1', steps: [] }
const ENV_INFO = { url: 'https://h', user: 'u', project: 'p' }
const RUN_DIR = '/out/BCIN-9/runs/20260730T000000Z-abcdef01'
const OPTS = { strategyTestRunDir: '/st' }

describe('unitSessionName', () => {
  it('is the base session name when no lane is supplied (serial dispatch)', () => {
    expect(unitSessionName('/runs/R')).toBe('qa-R')
    expect(unitSessionName('/runs/R', undefined)).toBe('qa-R')
    expect(unitSessionName('/runs/R', null)).toBe('qa-R')
  })

  it('is the lane session verbatim when one is supplied (parallel dispatch)', () => {
    expect(unitSessionName('/runs/R', 'qa-R-w3')).toBe('qa-R-w3')
  })

  // An empty string is the shape a caller reaches by threading an absent lane through a
  // `?? ''`. Treating it as "a lane named nothing" would bind every unit to "" — the exact
  // corruption the removed `:?` guard existed to prevent.
  it('treats an empty lane string as no lane, never as a session named ""', () => {
    expect(unitSessionName('/runs/R', '')).toBe('qa-R')
  })

  it('matches the ternary buildScenarioManifest applies to its own env block', () => {
    expect(unitSessionName('/runs/R')).toBe(deriveSessionName('/runs/R'))
    expect(unitSessionName('/runs/R', deriveLaneSessionName('/runs/R', 2)))
      .toBe(deriveLaneSessionName('/runs/R', 2))
  })
})

describe('buildSessionBootstrapBlock — literal session name', () => {
  it('names the session as a literal and no env var at all', () => {
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: 'qa-R-w2' })
    expect(md).toContain('qa-R-w2')
    expect(md).not.toMatch(/QA_BROWSER_PW_SESSION/)
    // The bash `${VAR:?}` guard is gone with the variable it guarded.
    expect(md).not.toMatch(/:\?/)
  })

  it('pins the open, the liveness grep and the PLAYWRIGHT_CLI_SESSION export to that literal', () => {
    const md = buildSessionBootstrapBlock({ headless: true, sessionName: 'qa-R-w2' })
    expect(md).toContain('playwright-cli -s="qa-R-w2" --config="context/playwright.config.json" open')
    expect(md).toContain('export PLAYWRIGHT_CLI_SESSION="qa-R-w2"')
    expect(md).toMatch(/grep -qE "\^\[\[:space:\]\]\*-\[\[:space:\]\]\+qa-R-w2:"/)
  })

  it('refuses to build a browser-unit block with no session to pin', () => {
    expect(() => buildSessionBootstrapBlock({ headless: true })).toThrow(/sessionName/)
    expect(() => buildSessionBootstrapBlock({ headless: true, sessionName: '' })).toThrow(/sessionName/)
  })

  // The name is interpolated into a `grep -qE` pattern and into double-quoted shell words, so a
  // name outside the [A-Za-z0-9_-] alphabet deriveSessionName sanitizes to would be a shell/regex
  // injection, not a session name. Reject rather than escape.
  it('refuses a name outside the shell-safe alphabet deriveSessionName produces', () => {
    for (const bad of ['qa-R w2', 'qa-R.*', 'qa-R"; rm -rf /', 'qa-R$(id)']) {
      expect(() => buildSessionBootstrapBlock({ headless: true, sessionName: bad })).toThrow(/session-safe/)
    }
  })
})

describe('buildScenarioPrompt — the session literal the executor actually reads', () => {
  it('defaults to the run dir\'s base session, byte-equal to the serial manifest env', () => {
    const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, RUN_DIR, OPTS)
    const manifest = buildScenarioManifest(RUN_DIR, SC, prompt)
    const session = manifest.requests[0].dispatch.env.QA_BROWSER_PW_SESSION
    expect(session).toBe('qa-BCIN-9')
    expect(prompt).toContain(`export PLAYWRIGHT_CLI_SESSION="${session}"`)
    expect(prompt).not.toMatch(/QA_BROWSER_PW_SESSION/)
  })

  it('takes an explicit lane session and pins the prompt to THAT, not to the base name', () => {
    const lane = deriveLaneSessionName(RUN_DIR, 3)
    const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, RUN_DIR, { ...OPTS, sessionName: lane })
    expect(prompt).toContain(`export PLAYWRIGHT_CLI_SESSION="${lane}"`)
    expect(prompt).not.toContain('export PLAYWRIGHT_CLI_SESSION="qa-BCIN-9"')
  })

  it('refuses to build when there is neither a run dir to derive from nor an explicit name', () => {
    expect(() => buildScenarioPrompt(SC, ENV_INFO, '', true, '', OPTS)).toThrow(/sessionName/)
  })
})

describe('assertPromptSessionMatches', () => {
  it('passes when the prompt was rendered for the session the request dispatches on', () => {
    expect(() => assertPromptSessionMatches('u1', 'qa-R-w1', 'qa-R-w1')).not.toThrow()
  })

  // An entry with no recorded promptSession is a test/legacy shape, not a violation — the
  // production dispatch paths all record it.
  it('is a no-op when the entry records no promptSession', () => {
    expect(() => assertPromptSessionMatches('u1', undefined, 'qa-R-w1')).not.toThrow()
  })

  it('throws naming both sessions when they diverge', () => {
    expect(() => assertPromptSessionMatches('u1', 'qa-R', 'qa-R-w2'))
      .toThrow(/u1.*qa-R.*qa-R-w2/)
  })
})

describe('buildScenarioBatchManifest — prompt/lane divergence is loud', () => {
  const s1 = { id: 'scenario-01', title: 'one', priority: 'P1' }
  const s2 = { id: 'scenario-02', title: 'two', priority: 'P1' }
  const laneSessions = [deriveLaneSessionName('/runs/r', 1), deriveLaneSessionName('/runs/r', 2)]

  it('accepts entries whose promptSession is the lane they dispatch on', () => {
    const entries = laneSessions.map((laneSession, i) => ({
      scenario: [s1, s2][i], prompt: `P${i}`, laneSession, promptSession: laneSession, generation: 1,
    }))
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions })
    expect(m.requests.map((r) => r.dispatch.env.QA_BROWSER_PW_SESSION)).toEqual(laneSessions)
  })

  // The whole class of bug this closes: a caller that builds prompts BEFORE assigning lanes
  // renders every prompt for the base session, and every lane then binds to the one session
  // SKILL.md kills before fan-out.
  it('rejects a prompt rendered for the base session on a lane request', () => {
    const entries = [{
      scenario: s1, prompt: 'P', laneSession: laneSessions[1], promptSession: 'qa-r', generation: 1,
    }]
    expect(() => buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions }))
      .toThrow(/scenario-01/)
  })

  // canaryWaves reassigns an entry's lane INSIDE this builder, i.e. after its prompt was
  // rendered. No production caller supplies it today; the guard makes the first one that does
  // fail loudly instead of shipping a prompt pinned to the wrong lane.
  it('rejects a wave reassignment that moves an entry off its rendered session', () => {
    const entries = [{
      scenario: s1, prompt: 'P', laneSession: laneSessions[0], promptSession: laneSessions[0], generation: 1,
    }]
    const canaryWaves = [{ lane: 1, canaries: [{ unitId: s1.id }] }]
    expect(() => buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions, canaryWaves }))
      .toThrow(/scenario-01/)
  })
})
