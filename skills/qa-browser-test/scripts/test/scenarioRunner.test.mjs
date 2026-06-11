import { readFileSync } from 'node:fs'
import { dirname as _dirname, resolve as _resolve } from 'node:path'
import { fileURLToPath as _ftu } from 'node:url'
import { describe, it, expect } from 'vitest'
import {
  sortByDependency,
  filterTestable,
  buildScenarioPrompt,
  buildScenarioManifest,
  buildExecutionPlan,
  filterByIds,
} from '../lib/scenarioRunner.mjs'
import { parseTestProgress } from '../lib/parseTestProgress.mjs'
import { attemptResultPath, attemptScreenshotsDir } from '../lib/unitContainer.mjs'
import { deriveLaneSessionName } from '../lib/sessionName.mjs'

const __scenarioDir = _dirname(_ftu(import.meta.url))

// headless=true is the default test mode

const SCENARIOS = [
  {
    id: 'scenario-01',
    title: 'Login test',
    priority: 'P1',
    testable: true,
    depends_on: [],
    steps: [{ action: 'goto login', selector_hint: '#login', expected_result: 'Page loads', blocking: true }],
  },
  {
    id: 'scenario-02',
    title: 'Dashboard test',
    priority: 'P1',
    testable: true,
    depends_on: ['scenario-01'],
    steps: [{ action: 'click dashboard', selector_hint: '.dashboard', expected_result: 'Dashboard loads', blocking: false }],
  },
  {
    id: 'scenario-03',
    title: 'Untestable scenario',
    priority: 'P3',
    testable: 'Requires physical device',
    depends_on: [],
    steps: [],
  },
]

const ENV_INFO = {
  url: 'https://test.example.com/Library/',
  user: 'testuser',
  project: 'BCIN-2681',
}

const OPTS = { strategyTestRunDir: '/runs/strategy/default' }

describe('scenarioRunner', () => {
  describe('sortByDependency', () => {
    it('sorts scenarios so dependencies come first', () => {
      const reversed = [SCENARIOS[1], SCENARIOS[0], SCENARIOS[2]]
      const sorted = sortByDependency(reversed)
      const ids = sorted.map((s) => s.id)
      expect(ids.indexOf('scenario-01')).toBeLessThan(ids.indexOf('scenario-02'))
    })

    it('handles scenarios with no dependencies', () => {
      const noDeps = [
        { id: 'a', depends_on: [] },
        { id: 'b', depends_on: [] },
      ]
      const sorted = sortByDependency(noDeps)
      expect(sorted).toHaveLength(2)
    })

    it('throws on circular dependency', () => {
      const circular = [
        { id: 'a', depends_on: ['b'] },
        { id: 'b', depends_on: ['a'] },
      ]
      expect(() => sortByDependency(circular)).toThrow(/circular/i)
    })
  })

  describe('filterTestable', () => {
    it('returns only testable scenarios', () => {
      const result = filterTestable(SCENARIOS)
      expect(result).toHaveLength(2)
      expect(result.every((s) => s.testable === true)).toBe(true)
    })

    it('filters out string-testable (reason) scenarios', () => {
      const result = filterTestable(SCENARIOS)
      expect(result.find((s) => s.id === 'scenario-03')).toBeUndefined()
    })
  })

  describe('buildScenarioPrompt — strategy-test preamble + capture-finding instructions', () => {
    const SC = SCENARIOS[0]
    const RUN_DIR = '/runs/strategy/abc'

    it('embeds the strategy-test preamble', () => {
      const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
      expect(prompt).toContain('Skill({skill:"strategy-test"})')
      expect(prompt).toContain(`STRATEGY_TEST_RUN_DIR = ${RUN_DIR}`)
    })

    it('explicitly tells the executor to invoke capture-finding inline per discovery', () => {
      const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
      expect(prompt).toMatch(/capture-finding/)
      expect(prompt).toMatch(/per discovery/i)
      // Should explicitly NOT instruct lessons_out array reporting — capture is direct now.
      expect(prompt).not.toContain('lessons_out')
    })

    it('contains no WIKI_INJECTED marker', () => {
      const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
      expect(prompt).not.toContain('WIKI_INJECTED')
    })

    it('throws when opts.strategyTestRunDir is missing', () => {
      expect(() => buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', {})).toThrow(/strategyTestRunDir/)
    })
  })

  describe('buildScenarioPrompt', () => {
    it('includes scenario details', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).toContain('Login test')
      expect(prompt).toContain('https://test.example.com/Library/')
      expect(prompt).toContain('playwright-cli')
    })

    it('includes lessons when provided', () => {
      const lessons = '## Lessons\n- Save button needs double click'
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, lessons, true, '', OPTS)
      expect(prompt).toContain('Save button needs double click')
    })

    it('includes step details', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).toContain('goto login')
      expect(prompt).toContain('#login')
    })

    it('includes absolute outputDir and mkdir-p when outputDir provided', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '/abs/out/BCIN-2681', OPTS)
      expect(prompt).toContain('mkdir -p /abs/out/BCIN-2681')
      expect(prompt).toContain('absolute paths')
    })

    it('includes screenshots directory path when outputDir provided', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '/abs/out/BCIN-2681', OPTS)
      expect(prompt).toContain('/abs/out/BCIN-2681/screenshots/scenario-01/')
    })

    it('works without outputDir (backward compat)', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).toContain('scenario-01')
      expect(prompt).not.toContain('mkdir -p')
    })

    it('does not contain gstack or $B browser references', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).not.toContain('gstack')
      expect(prompt).not.toContain('$B ')
      // attach --cdp is allowed only inside the bootstrap "Do NOT call" warning;
      // covered by the per-unit-rework test below.
    })

    it('passes --no-headless flag in browser ref when headless is false', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', false, '', OPTS)
      expect(prompt).toContain('--no-headless')
    })

    it('omits --no-headless flag when headless is true', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).not.toContain('--no-headless')
    })
  })

  describe('buildScenarioManifest', () => {
    it('returns valid spawn manifest with scenario id in label', () => {
      const manifest = buildScenarioManifest('/out', SCENARIOS[0], 'prompt text')
      expect(manifest.requests).toHaveLength(1)
      const req = manifest.requests[0]
      expect(req.openclaw.agentName).toBe('qa-scenario-executor')
      expect(req.openclaw.args.label).toContain('scenario-01')
      expect(req.openclaw.args.task).toBe('prompt text')
    })

    it('sets output_file to scenarios/<id>/result.json and output_format to json', () => {
      const manifest = buildScenarioManifest('/out', SCENARIOS[0], 'prompt text')
      const args = manifest.requests[0].openclaw.args
      expect(args.output_file).toBe('/out/scenarios/scenario-01/result.json')
      expect(args.output_format).toBe('json')
    })
  })

  describe('buildExecutionPlan', () => {
    it('returns sorted, filtered scenarios with run order', () => {
      const plan = buildExecutionPlan(SCENARIOS)
      expect(plan.testable).toHaveLength(2)
      expect(plan.skipped).toHaveLength(1)
      expect(plan.testable[0].id).toBe('scenario-01')
      expect(plan.testable[1].id).toBe('scenario-02')
    })
  })

  describe('filterByIds', () => {
    it('returns only matching scenarios', () => {
      const scenarios = [
        { id: 's-01', title: 'A' },
        { id: 's-02', title: 'B' },
        { id: 's-03', title: 'C' },
      ]
      const result = filterByIds(scenarios, 's-01,s-03')
      expect(result).toHaveLength(2)
      expect(result.map(s => s.id)).toEqual(['s-01', 's-03'])
    })

    it('returns empty array when no matches', () => {
      const scenarios = [{ id: 's-01', title: 'A' }]
      const result = filterByIds(scenarios, 's-99')
      expect(result).toEqual([])
    })

    it('handles single ID (no comma)', () => {
      const scenarios = [
        { id: 's-01', title: 'A' },
        { id: 's-02', title: 'B' },
      ]
      const result = filterByIds(scenarios, 's-02')
      expect(result).toHaveLength(1)
      expect(result[0].id).toBe('s-02')
    })

    it('ignores non-existent IDs without error', () => {
      const scenarios = [{ id: 's-01', title: 'A' }]
      const result = filterByIds(scenarios, 's-01,s-nonexistent')
      expect(result).toHaveLength(1)
    })

    it('handles empty filter string', () => {
      const scenarios = [{ id: 's-01', title: 'A' }]
      const result = filterByIds(scenarios, '')
      expect(result).toEqual([])
    })
  })
})

describe('buildScenarioPrompt — multi-env (envs)', () => {
  const MULTI_ENV_INFO = {
    envs: {
      library: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary' },
        users: {
          admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' },
        },
      },
    },
    project: 'BCIN-2681',
  }

  const SCENARIO_WITH_SLOT_REFS = {
    id: 'scenario-02',
    title: 'Second user sees banner',
    priority: 'P1',
    testable: true,
    depends_on: [],
    steps: [
      { action: 'Open {library.default.url}', expected_result: 'Login page loads', blocking: true },
      { action: 'Log in as {library.admin.user}', expected_result: 'Library home visible', blocking: true },
    ],
  }

  const MULTI_OPTS = { strategyTestRunDir: '/runs/strategy/multi' }

  it('emits an Environment Pool table in the prompt', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true, '', MULTI_OPTS)
    expect(prompt).toContain('## Environment Pool')
    expect(prompt).toContain('| library | default | admin |')
  })

  it('resolves {role.slot.url} placeholders inside step actions', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true, '', MULTI_OPTS)
    expect(prompt).toContain('Action: Open https://lib.com/MicroStrategyLibrary')
    expect(prompt).not.toContain('{library.default.url}')
  })

  it('resolves {role.slot.user} placeholders inside step actions', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true, '', MULTI_OPTS)
    expect(prompt).toContain('Action: Log in as mstr1')
    // The Steps section itself must not contain unresolved placeholders.
    const stepsIdx = prompt.indexOf('### Steps')
    const postStepsIdx = prompt.indexOf('\n## ', stepsIdx)
    const stepsBlock = prompt.slice(stepsIdx, postStepsIdx > -1 ? postStepsIdx : undefined)
    expect(stepsBlock).not.toContain('{library.admin.user}')
  })

  it('includes pass_env references for every user slot', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true, '', MULTI_OPTS)
    expect(prompt).toContain('$QA_LIBRARY_ADMIN_PASS')
  })

  it('falls back to legacy env block when envs is absent', () => {
    const legacyEnv = { url: 'https://x.com/Library', user: 'u1', project: 'p' }
    const prompt = buildScenarioPrompt(SCENARIOS[0], legacyEnv, '', true, '', MULTI_OPTS)
    expect(prompt).toContain('## Environment')
    expect(prompt).toContain('- URL: https://x.com/Library')
    expect(prompt).not.toContain('## Environment Pool')
  })
})

describe('buildScenarioPrompt — unresolved slot refs', () => {
  const ENV = {
    envs: {
      library: {
        urls: { default: 'https://lib.com/Library' },
        users: { admin: { user: 'u1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } },
      },
    },
  }

  it('annotates unresolved refs inline rather than throwing', () => {
    const scenario = {
      id: 'scenario-bad',
      title: 'Missing slot',
      priority: 'P1',
      testable: true,
      depends_on: [],
      steps: [
        { action: 'Open {library.typo.url}', expected_result: 'nav works', blocking: true },
      ],
    }
    const prompt = buildScenarioPrompt(scenario, ENV, '', true, '', { strategyTestRunDir: '/runs/strategy/bad' })
    expect(prompt).toContain('UNRESOLVED_SLOT_REF')
    expect(prompt).toContain('library.typo.url')
  })
})

describe('buildScenarioPrompt — fed by parseTestProgress', () => {
  it('includes all steps from the BCFR-3695 fixture for a multi-step scenario', () => {
    const md = readFileSync(_resolve(__scenarioDir, 'fixtures/test_progress_BCFR-3695.md'), 'utf8')
    const { scenarios } = parseTestProgress(md)
    // Pick the scenario with the most steps to assert full step transmission
    const target = scenarios.reduce((best, s) =>
      (s.steps || []).length > (best.steps || []).length ? s : best, scenarios[0])
    expect(target).toBeTruthy()
    expect((target.steps || []).length).toBeGreaterThanOrEqual(5)
    const prompt = buildScenarioPrompt(target, { envs: {} }, '', true, '/tmp/x', { strategyTestRunDir: '/tmp/st' })
    const stepCount = (prompt.match(/^\d+\. Action:/gm) || []).length
    expect(stepCount).toBe(target.steps.length)
  })
})

const sc = { id: 'scenario-01', title: 'login flow', priority: 'P1', steps: [{ action: 'Open URL', expected_result: 'home page' }] }

describe('buildScenarioManifest (per-unit rework)', () => {
  it('writes result.json into scenarios/<id>/', () => {
    const m = buildScenarioManifest('/runs/R', sc, 'prompt')
    expect(m.requests[0].openclaw.args.output_file).toBe('/runs/R/scenarios/scenario-01/result.json')
  })
  it('emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID / QA_BROWSER_PW_SESSION', () => {
    const m = buildScenarioManifest('/runs/R', sc, 'prompt')
    expect(m.requests[0].openclaw.env).toMatchObject({
      QA_BROWSER_SCREENSHOT_DIR: '/runs/R/scenarios/scenario-01/screenshots',
      QA_BROWSER_USAGE_PATH: '/runs/R/scenarios/scenario-01/usage.json',
      QA_BROWSER_UNIT_ID: 'scenario-01',
      QA_BROWSER_PW_SESSION: 'qa-R',
    })
  })
})

describe('buildScenarioPrompt (per-unit rework)', () => {
  it('includes Known Product Gaps block with all three 26.07 gap ids', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toContain('## Known Product Gaps')
    expect(prompt).toContain('GAP-2607-SELECTOR-FORMAT-UI')
    expect(prompt).toContain('GAP-2607-AM-SELECTOR-MOVE-TO')
    expect(prompt).toContain('GAP-2607-GROUP-MOVE-TO')
  })

  it('Known Product Gaps block appears before the Instructions section', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    const gapsIdx = prompt.indexOf('## Known Product Gaps')
    const instructionsIdx = prompt.indexOf('## Instructions')
    expect(gapsIdx).toBeGreaterThan(-1)
    expect(instructionsIdx).toBeGreaterThan(-1)
    expect(gapsIdx).toBeLessThan(instructionsIdx)
  })

  it('Known Product Gaps block contains the PRODUCT_GAP error code and blocked status instruction', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toContain('PRODUCT_GAP')
    expect(prompt).toMatch(/status.*blocked|blocked.*status/i)
  })

  it('Known Product Gaps block contains the do-not-mask-fixed-gap instruction', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/fix(ed)?.*proceed|now exists.*proceed|control.*now.*proceed|no longer.*gap/i)
  })

  it('includes Screenshot Location block (no longer includes Usage Sidecar — orchestrator handles it)', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Screenshot Location/)
    expect(prompt).not.toMatch(/## Usage Sidecar/)
    expect(prompt).toMatch(/\$QA_BROWSER_SCREENSHOT_DIR/)
  })
  it('result example uses errors[] shape with screenshot field', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/"errors":/)
    expect(prompt).toMatch(/"screenshot":/)
  })
  it('embeds the session bootstrap block and the QA_BROWSER_PW_SESSION env var', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Browser session/)
    expect(prompt).toMatch(/\$QA_BROWSER_PW_SESSION/)
    expect(prompt).toMatch(/PLAYWRIGHT_CLI_SESSION/)
  })
  it('only mentions attach --cdp inside a do-not warning, never as a positive instruction', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    // The bootstrap block adds exactly one mention inside a "Do NOT call ... attach --cdp" warning.
    const cdpMatches = prompt.match(/attach\s+--cdp/g) || []
    expect(cdpMatches.length).toBeLessThanOrEqual(1)
    if (cdpMatches.length === 1) {
      expect(prompt).toMatch(/Do NOT call[^.]*attach\s+--cdp/i)
    }
  })
})

describe('buildScenarioManifest — per-lane fenced redispatch (Plan C)', () => {
  const scenario = { id: 'scenario-01', title: 'one', priority: 'P1' }

  it('default (no lane opts): writes to the canonical container + shared session (back-compat)', () => {
    const m = buildScenarioManifest('/runs/r', scenario)
    const req = m.requests[0].openclaw
    expect(req.args.output_file).toBe('/runs/r/scenarios/scenario-01/result.json')
    expect(req.env.QA_BROWSER_PW_SESSION).toBe('qa-r')
    expect(req.env.QA_BROWSER_SCREENSHOT_DIR).toBe('/runs/r/scenarios/scenario-01/screenshots')
  })

  it('with { laneSession, generation }: writes to attempts/<gen>/ and pins the lane session', () => {
    const m = buildScenarioManifest('/runs/r', scenario, undefined, {
      laneSession: deriveLaneSessionName('/runs/r', 2),
      generation: 3,
    })
    const req = m.requests[0].openclaw
    expect(req.args.output_file).toBe(attemptResultPath('/runs/r', 'scenario', 'scenario-01', 3))
    expect(req.env.QA_BROWSER_PW_SESSION).toBe('qa-r-w2')
    expect(req.env.QA_BROWSER_SCREENSHOT_DIR).toBe(attemptScreenshotsDir('/runs/r', 'scenario', 'scenario-01', 3))
  })
})

describe('buildScenarioPrompt — C3/C2 flag wiring (Plan C)', () => {
  const scenario = { id: 'scenario-01', title: 'one', priority: 'P1', steps: [] }
  const envInfo = { url: 'https://h', user: 'u', project: 'p' }
  const opts = { strategyTestRunDir: '/runs/st' }

  it('OFF by default: prompt contains neither the C3 read loop nor the C2 probes (back-compat)', () => {
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', opts)
    expect(prompt).not.toMatch(/C3 — Error-channel capture/)
    expect(prompt).not.toMatch(/C2 — Simple adversarial probes/)
  })

  it('ON: with opts.c3Enabled it injects the C3 read loop and the C2 probes', () => {
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', { ...opts, c3Enabled: true })
    expect(prompt).toMatch(/C3 — Error-channel capture/)
    expect(prompt).toMatch(/C2 — Simple adversarial probes/)
    expect(prompt).toMatch(/watermark/i)
  })
})

describe('buildScenarioPrompt — persistence probe flag wiring (Phase 2, 001)', () => {
  const base = { id: 'c8p1-move', title: 'Move group', priority: 'P1',
    steps: [{ action: 'Move group to Chapter 7' }, { action: 'Save the dashboard' }] }
  const opts = (extra) => ({ strategyTestRunDir: '/tmp/st', ...extra })

  it('omits the persistence probe when persistenceProbeEnabled is false (default — back-compat)', () => {
    const p = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts())
    expect(p).not.toMatch(/In-place persistence probe/i)
  })
  it('injects the persistence probe when enabled AND the scenario has a Save step', () => {
    const p = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts({ persistenceProbeEnabled: true }))
    expect(p).toContain('In-place persistence probe')
  })
  it('omits the persistence probe when enabled but the scenario has no Save step', () => {
    const noSave = { ...base, steps: [{ action: 'Duplicate the filter' }] }
    const p = buildScenarioPrompt(noSave, { url: 'u' }, '', true, '', opts({ persistenceProbeEnabled: true }))
    expect(p).not.toMatch(/In-place persistence probe/i)
  })
})

describe('buildScenarioPrompt — invariant assertions block flag wiring (Phase 2, 002)', () => {
  const base = { id: 'c8p1-copy', title: 'Copy group', priority: 'P1',
    steps: [{ action: 'Copy group to Chapter 7' }] }
  const opts = (extra) => ({ strategyTestRunDir: '/tmp/st', ...extra })

  it('omits the invariant block when boundInvariants is empty (default — byte-compat)', () => {
    const p = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts())
    expect(p).not.toMatch(/C1 — Invariant assertions/i)
    expect(p).not.toMatch(/inv_id/i)
  })
  it('omits the invariant block when boundInvariants is explicitly empty array', () => {
    const p = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts({ boundInvariants: [] }))
    expect(p).not.toMatch(/C1 — Invariant assertions/i)
  })
  it('injects the invariant block when boundInvariants has entries', () => {
    const boundInvariants = [{ inv_id: 'x42', invariant_text: 'test invariant', runtime_predicate: 'always' }]
    const p = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts({ boundInvariants }))
    expect(p).toContain('x42')
  })
  it('injects the invariant block after the persistence section', () => {
    const saveBase = { ...base, steps: [{ action: 'Copy and Save' }] }
    const boundInvariants = [{ inv_id: 'y99', invariant_text: 'parity check', runtime_predicate: 'co_copied' }]
    const p = buildScenarioPrompt(saveBase, { url: 'u' }, '', true, '', opts({
      persistenceProbeEnabled: true,
      boundInvariants,
    }))
    const persIdx = p.indexOf('In-place persistence probe')
    const invIdx = p.indexOf('y99')
    expect(persIdx).toBeGreaterThan(-1)
    expect(invIdx).toBeGreaterThan(persIdx)
  })
})
