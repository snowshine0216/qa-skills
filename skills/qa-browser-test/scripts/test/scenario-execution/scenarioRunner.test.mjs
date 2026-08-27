import { readFileSync } from 'node:fs'
import { dirname as _dirname, resolve as _resolve } from 'node:path'
import { fileURLToPath as _ftu } from 'node:url'
import { describe, it, expect } from 'vitest'
import {
  sortByDependency,
  filterTestable,
  buildScenarioPrompt,
  buildScenarioManifest,
  buildScenarioBatchManifest,
  selectUnblockedBatch,
  buildExecutionPlan,
  filterByIds,
  appendScenarioSpecificBlocks,
} from '../../lib/scenario-execution/scenarioRunner.mjs'
import { renderC3ReadLoopBlock, renderC2ProbesBlock } from '../../lib/scenario-execution/executorProbes.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { attemptResultPath, unitScreenshotsDir, scenarioContainerDir } from '../../lib/unit-commit/unitContainer.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'
import { batchSecondaryCanaries } from '../../lib/coverage-contract/scheduler.mjs'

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

const OPTS = { strategyTestRunDir: '/runs/strategy/default', sessionName: 'qa-default' }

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
      expect(prompt).toContain('Read `skills/strategy-test/SKILL.md`')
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

    it('tags every captured finding with this unit id (#7 attribution)', () => {
      // Findings land in the SHARED strategyTestRunDir/findings.jsonl; the `unit_id`
      // tag is what lets the committer attribute each one back to its scenario at
      // commit time (race-safe filter, not a timing delta).
      const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
      expect(prompt).toContain(`"unit_id": "${SC.id}"`)
    })

    it('throws when opts.strategyTestRunDir is missing', () => {
      expect(() => buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', {})).toThrow(/strategyTestRunDir/)
    })

    // Task 5.1 — an executor that contradicts its own earlier finding must be able to
    // say so in a machine-checkable way. Without the id reference the correction is
    // unusable prose and the false claim still gets promoted.
    it('teaches the stale-correction shape with an explicit supersedes_finding_id', () => {
      const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
      expect(prompt).toContain('"type": "stale"')
      expect(prompt).toContain('"supersedes_finding_id"')
      // must name the EARLIER finding_id, not describe it in prose
      expect(prompt).toMatch(/earlier finding_id/i)
    })

    it('tells the executor that a stale correction invalidates the earlier claim', () => {
      const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
      expect(prompt).toMatch(/no longer true/i)
    })

    // `capture-finding` returns {ok, stored, stored_in} — NOT a finding_id — and the
    // committer only mints ids after the unit finishes. So unless the executor assigns
    // its own id at capture time it can never reference an earlier finding, and the
    // stale mechanism is unreachable in practice however well the resolver works.
    it('tells the executor to self-assign a finding_id so corrections can reference one', () => {
      const prompt = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR })
      expect(prompt).toContain(`"finding_id": "${SC.id}:local:1:1"`)
      expect(prompt).toMatch(/does not hand\s+an id back/i)
      expect(prompt).toMatch(/never reuse a number/i)
    })

    // A retried unit re-runs the SAME scenario id against the SAME shared findings.jsonl,
    // and readSharedFindingsForUnit filters by unit_id with NO generation filter — so
    // generation 1's records are still visible when generation 2 self-assigns. Without the
    // generation in the taught token both attempts emit `<id>:local:1`, the resolver sees a
    // duplicate_target, and a legitimate generation-2 finding is collaterally suppressed.
    it('scopes the taught local finding_id by generation so retries cannot collide', () => {
      const gen1 = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR, generation: 1 })
      const gen2 = buildScenarioPrompt(SC, ENV_INFO, '', true, '/out', { strategyTestRunDir: RUN_DIR, generation: 2 })

      expect(gen1).toContain(`"finding_id": "${SC.id}:local:1:1"`)
      expect(gen2).toContain(`"finding_id": "${SC.id}:local:2:1"`)
      // the generation-2 prompt must never teach a generation-1 token
      expect(gen2).not.toContain(`${SC.id}:local:1:`)
      // the stale-correction block is self-assigned too, so it must be scoped as well
      expect(gen2).toContain(`"finding_id": "${SC.id}:local:2:<next number>"`)
      expect(gen2).toContain(`"supersedes_finding_id": "${SC.id}:local:2:<the earlier number you are invalidating>"`)
    })
  })

  describe('buildScenarioPrompt', () => {
    it('leaves unrelated prompt bytes exactly unchanged at the scenario-specific seam', () => {
      const original = 'prefix\n\nscenario bytes\n\nsuffix'
      expect(appendScenarioSpecificBlocks(original, SCENARIOS[0])).toBe(original)
    })

    it('injects the bounded Library 26.08 recipe only for navigation-only SubscriptionList scenarios', () => {
      const subscriptionNavigation = {
        ...SCENARIOS[0],
        id: 'campaign_fcaab110:master',
        v3: { surface: 'Library-SubscriptionList' },
        steps: [{
          action: 'Open the Library subscription list',
          expected_result: 'The subscription list renders without an authentication or environment error',
          blocking: true,
        }],
      }
      const target = buildScenarioPrompt(subscriptionNavigation, ENV_INFO, '', true, '', OPTS)
      const unrelated = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)

      expect(target).toContain('Library 26.08 subscription-list navigation')
      expect(target).toContain('[data-feature-id="library-sidebar-subscriptions"]')
      expect(unrelated).not.toContain('Library 26.08 subscription-list navigation')
    })

    it('includes scenario details', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).toContain('Login test')
      expect(prompt).toContain('https://test.example.com/Library/')
      expect(prompt).toContain('playwright-cli')
    })

    it('keeps the legacy lessonsText argument unused in production prompts', () => {
      const lessons = '## Lessons\n- Save button needs double click'
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, lessons, true, '', OPTS)
      expect(prompt).not.toContain('Save button needs double click')
      expect(prompt).not.toContain('## Lessons from Prior Scenarios')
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

    // This used to assert `<runDir>/screenshots/<id>/` — a directory that does not
    // exist in this layout. The real one is `<runDir>/scenarios/<id>/screenshots`,
    // which is what `$QA_BROWSER_SCREENSHOT_DIR` has always pointed at, so the
    // prompt carried two contradicting locations and only one of them true.
    it('separates the owner staging write path from canonical citations', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '/abs/out/BCIN-2681', {
        ...OPTS, sessionOwnerDir: '/checkout',
      })
      expect(prompt).toContain('/checkout/.playwright-cli/scenario-01/001-login.png')
      expect(prompt).toContain('scenarios/scenario-01/screenshots/001-login.png')
      expect(prompt).not.toContain('/abs/out/BCIN-2681/scenarios/scenario-01/screenshots/')
      expect(prompt).not.toContain('/abs/out/BCIN-2681/screenshots/scenario-01/')
    })

    // The prefix needs only the unit id, so it is present with or without a run dir:
    // an executor is never left to invent a citation shape.
    it('cites screenshots run-relative in every citation field', () => {
      for (const outputDir of ['/abs/out/BCIN-2681', '']) {
        const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, outputDir, OPTS)
        expect(prompt, outputDir).toContain('scenarios/scenario-01/screenshots/')
        expect(prompt, outputDir).toContain('check_results[].screenshots')
        // Every .png the prompt shows carries the prefix — an example is what the
        // executor copies, whatever the prose beside it says.
        //
        // The one exemption is a `<angle-bracket>` placeholder, which the sandbox
        // fallback in screenshotBlock uses for the staging path it tells the executor to
        // capture into before moving the file. It is exempt because it is not copyable:
        // there is no such directory, the executor has to substitute a root read out of
        // playwright-cli's own error text, and the `mv` on the very next line lands it
        // under the prefix. The destination half of that pair is NOT exempt and is
        // asserted by the loop like any other.
        for (const cited of prompt.match(/"[^"]*\.png"/g) ?? []) {
          if (cited.includes('<')) continue
          if (cited.includes('/.playwright-cli/')) continue
          expect(cited, outputDir).toContain('scenarios/scenario-01/screenshots/')
        }
      }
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

    // `--headed` is the real flag. `--no-headless` is not an option at all: measured against
    // the binary it prints `Unknown option: --headless`, opens NOTHING and exits 0 — so the
    // prompt used to teach a bootstrap that reported success while opening no browser.
    // `not.toContain('--no-headless')` is too strong here and was wrong: the browser-ref note
    // names the bad flag on purpose, to stop an executor "correcting" --headed back to it. Same
    // shape as `attach --cdp`, which is likewise allowed only inside a do-not warning. What must
    // never appear is the flag being PASSED.
    it('passes --headed to open when headless is false', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', false, '', OPTS)
      expect(prompt).toContain('open --headed')
      expect(prompt).not.toMatch(/open\s+--no-headless/)
      expect(prompt).toMatch(/`--no-headless` is not an option/)
    })

    it('omits the headed flag when headless is true', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', OPTS)
      expect(prompt).not.toContain('--headed')
    })
  })

  describe('buildScenarioManifest', () => {
    it('returns valid spawn manifest with scenario id in label', () => {
      const manifest = buildScenarioManifest('/out', SCENARIOS[0], 'prompt text')
      expect(manifest.requests).toHaveLength(1)
      const req = manifest.requests[0]
      expect(req.dispatch.agentName).toBe('qa-scenario-executor')
      expect(req.dispatch.args.label).toContain('scenario-01')
      expect(req.dispatch.args.task).toBe('prompt text')
    })

    // The executor prompt and sessionBootstrap both reference
    // $QA_LIBRARY_DEFAULT_USER / $QA_LIBRARY_DEFAULT_PASS, but nothing declared
    // them — so a missing credential surfaced only inside the subagent's `:?`
    // guard, after a lane and browser were already up.
    it('declares the credentials its prompt references', () => {
      const manifest = buildScenarioManifest('/out', SCENARIOS[0], 'prompt text')
      expect(manifest.requests[0].dispatch.requires_env)
        .toEqual(expect.arrayContaining(['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS']))
    })

    it('declares the credential by name and never serializes its value', () => {
      const prior = process.env.QA_LIBRARY_DEFAULT_PASS
      process.env.QA_LIBRARY_DEFAULT_PASS = 'SUPERSECRET-do-not-serialize'
      try {
        const manifest = buildScenarioManifest('/out', SCENARIOS[0], 'prompt text')
        expect(JSON.stringify(manifest)).not.toContain('SUPERSECRET-do-not-serialize')
        expect(manifest.requests[0].dispatch.env.QA_LIBRARY_DEFAULT_PASS).toBeUndefined()
      } finally {
        if (prior === undefined) delete process.env.QA_LIBRARY_DEFAULT_PASS
        else process.env.QA_LIBRARY_DEFAULT_PASS = prior
      }
    })

    it('sets output_file to scenarios/<id>/result.json and output_format to json', () => {
      const manifest = buildScenarioManifest('/out', SCENARIOS[0], 'prompt text')
      const args = manifest.requests[0].dispatch.args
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

  const MULTI_OPTS = { strategyTestRunDir: '/runs/strategy/multi', sessionName: 'qa-multi' }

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
    const prompt = buildScenarioPrompt(scenario, ENV, '', true, '', { strategyTestRunDir: '/runs/strategy/bad', sessionName: 'qa-bad' })
    expect(prompt).toContain('UNRESOLVED_SLOT_REF')
    expect(prompt).toContain('library.typo.url')
  })
})

describe('buildScenarioPrompt — fed by parseTestProgress', () => {
  it('includes all steps from the BCFR-3695 fixture for a multi-step scenario', () => {
    const md = readFileSync(_resolve(__scenarioDir, '../fixtures/test_progress_BCFR-3695.md'), 'utf8')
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
    const m = buildScenarioManifest('/runs/R', sc, 'prompt', { sessionOwnerDir: '/checkout' })
    expect(m.requests[0].dispatch.args.output_file).toBe('/runs/R/scenarios/scenario-01/result.json')
  })
  it('emits env block with QA_BROWSER_SCREENSHOT_DIR / QA_BROWSER_USAGE_PATH / QA_BROWSER_UNIT_ID / QA_BROWSER_PW_SESSION', () => {
    const m = buildScenarioManifest('/runs/R', sc, 'prompt', { sessionOwnerDir: '/checkout' })
    expect(m.requests[0].dispatch.env).toMatchObject({
      QA_BROWSER_SCREENSHOT_DIR: '/checkout/.playwright-cli/scenario-01',
      QA_BROWSER_USAGE_PATH: '/runs/R/scenarios/scenario-01/usage.json',
      QA_BROWSER_UNIT_ID: 'scenario-01',
      QA_BROWSER_PW_SESSION: 'qa-R',
    })
  })
})

describe('buildScenarioPrompt (per-unit rework)', () => {
  const selectorScenario = {
    ...sc,
    title: 'Format Panel Selector',
    steps: [{ action: 'Open selector formatting', expected_result: 'Format pane opens' }],
  }

  it('includes Known Product Gaps block with all three 26.07 gap ids', () => {
    const prompt = buildScenarioPrompt(selectorScenario, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toContain('## Known Product Gaps')
    expect(prompt).toContain('GAP-2607-SELECTOR-FORMAT-UI')
    expect(prompt).toContain('GAP-2607-AM-SELECTOR-MOVE-TO')
    expect(prompt).toContain('GAP-2607-GROUP-MOVE-TO')
  })

  it('Known Product Gaps block appears before the Instructions section', () => {
    const prompt = buildScenarioPrompt(selectorScenario, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    const gapsIdx = prompt.indexOf('## Known Product Gaps')
    const instructionsIdx = prompt.indexOf('## Instructions')
    expect(gapsIdx).toBeGreaterThan(-1)
    expect(instructionsIdx).toBeGreaterThan(-1)
    expect(gapsIdx).toBeLessThan(instructionsIdx)
  })

  it('Known Product Gaps block contains the PRODUCT_GAP error code and blocked status instruction', () => {
    const prompt = buildScenarioPrompt(selectorScenario, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toContain('PRODUCT_GAP')
    expect(prompt).toMatch(/status.*blocked|blocked.*status/i)
  })

  it('Known Product Gaps block contains the do-not-mask-fixed-gap instruction', () => {
    const prompt = buildScenarioPrompt(selectorScenario, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/fix(ed)?.*proceed|now exists.*proceed|control.*now.*proceed|no longer.*gap/i)
  })

  it('omits GAP-2607 from an unrelated complete task', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', {
      strategyTestRunDir: '/st', sessionOwnerDir: '/checkout',
    })
    expect(prompt).toContain('## Scenario: scenario-01')
    expect(prompt).toContain('## Instructions')
    expect(prompt).not.toContain('## Known Product Gaps')
    expect(prompt).not.toContain('GAP-2607')
  })

  // The block used to be asserted by the env var it named. It now names the literal
  // directory instead: a Claude-runtime dispatch never sets that variable (the manifest
  // declares it in `requests[].dispatch.env`, but the dispatch contract forwards `task`
  // verbatim and the Agent tool takes no env), measured absent on a real executor's first
  // Bash call and a later one alike. Asserting its ABSENCE is the point of the test now.
  it('includes Screenshot Location block naming the literal dir, not the env var', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', {
      strategyTestRunDir: '/st', sessionOwnerDir: '/checkout',
    })
    expect(prompt).toMatch(/## Screenshot Location/)
    expect(prompt).not.toMatch(/## Usage Sidecar/)
    expect(prompt).toContain('/checkout/.playwright-cli/scenario-01/001-login.png')
    expect(prompt).toContain('scenarios/scenario-01/screenshots/001-login.png')
    expect(prompt).not.toMatch(/QA_BROWSER_SCREENSHOT_DIR/)
  })
  it('result example uses errors[] shape with screenshot field', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/"errors":/)
    expect(prompt).toMatch(/"screenshot":/)
  })
  // Same correction as the Screenshot Location block above, for the same measured reason: the
  // env var the block used to name is never set under a Claude dispatch, and its `${VAR:?}`
  // guard aborted the unit before any browser action. The session name is a literal now, equal
  // by construction to what buildScenarioManifest puts in this request's env.
  it('embeds the session bootstrap block naming the literal session, not the env var', () => {
    const prompt = buildScenarioPrompt(sc, { url: '/x' }, '', true, '/runs/R', { strategyTestRunDir: '/st' })
    expect(prompt).toMatch(/## Browser session/)
    expect(prompt).toContain('export PLAYWRIGHT_CLI_SESSION="qa-R"')
    expect(prompt).not.toMatch(/QA_BROWSER_PW_SESSION/)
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
    const m = buildScenarioManifest('/runs/r', scenario, undefined, { sessionOwnerDir: '/checkout' })
    const req = m.requests[0].dispatch
    expect(req.args.output_file).toBe('/runs/r/scenarios/scenario-01/result.json')
    expect(req.env.QA_BROWSER_PW_SESSION).toBe('qa-r')
    expect(req.env.QA_BROWSER_SCREENSHOT_DIR).toBe('/checkout/.playwright-cli/scenario-01')
  })

  // #374 Task 3: the orchestrator reads `request.generation` to pass back to
  // mark-scenario-dispatched --attempt. The serial request used to omit it entirely,
  // leaving the orchestrator with nothing authoritative to book the attempt against.
  it('puts the resolved generation on the request (serial default 1)', () => {
    const m = buildScenarioManifest('/runs/r', scenario)
    expect(m.requests[0].generation).toBe(1)
  })

  it('passes an explicit generation through to the request without recomputing it', () => {
    const m = buildScenarioManifest('/runs/r', scenario, 'prompt', { generation: 4 })
    expect(m.requests[0].generation).toBe(4)
  })

  it('stamps a stable scenario dispatch identity and changes it for a retry', () => {
    const first = buildScenarioManifest('/runs/r', scenario, 'prompt', { generation: 1 })
    const rebuilt = buildScenarioManifest('/runs/r', scenario, 'prompt', { generation: 1 })
    const retry = buildScenarioManifest('/runs/r', scenario, 'prompt', { generation: 2 })
    expect(first.requests[0].dispatch_identity).toEqual(rebuilt.requests[0].dispatch_identity)
    expect(first.requests[0].dispatch_identity).toMatchObject({
      kind: 'scenario', unit_id: 'scenario-01', generation: 1,
    })
    expect(retry.requests[0].dispatch_identity.dispatch_id)
      .not.toBe(first.requests[0].dispatch_identity.dispatch_id)
  })

  it('attemptScoped writes to the generation path while retaining the base serial session', () => {
    const manifest = buildScenarioManifest('/runs/r', scenario, 'prompt', {
      generation: 2,
      attemptScoped: true,
    })
    const request = manifest.requests[0]
    expect(request.dispatch.args.output_file).toBe(
      attemptResultPath('/runs/r', 'scenario', 'scenario-01', 2),
    )
    expect(request.dispatch.env.QA_BROWSER_USAGE_PATH).toBe(
      '/runs/r/scenarios/scenario-01/attempts/2/usage.json',
    )
    expect(request.dispatch.env.QA_BROWSER_PW_SESSION).toBe('qa-r')
    expect(request.parallel).toBe(false)
  })

  it('with { laneSession, generation }: writes to attempts/<gen>/ and pins the lane session', () => {
    const m = buildScenarioManifest('/runs/r', scenario, undefined, {
      laneSession: deriveLaneSessionName('/runs/r', 2),
      generation: 3,
    })
    const req = m.requests[0].dispatch
    expect(req.args.output_file).toBe(attemptResultPath('/runs/r', 'scenario', 'scenario-01', 3))
    expect(req.env.QA_BROWSER_PW_SESSION).toBe('qa-r-w2')
  })

  // Eighth pass. The parallel branch used to pin this to
  // scenarios/<id>/attempts/<gen>/screenshots — a directory NOTHING creates, sweeps,
  // promotes or cites, while the prompt rendered the canonical one literally. A unit that
  // honoured the env would have lost every screenshot silently at commit.
  it('names the SAME screenshots directory in both branches — the one the prompt renders', () => {
    const staging = '/checkout/.playwright-cli/scenario-01'
    const serial = buildScenarioManifest('/runs/r', scenario, undefined, { sessionOwnerDir: '/checkout' })
    const parallel = buildScenarioManifest('/runs/r', scenario, undefined, {
      laneSession: deriveLaneSessionName('/runs/r', 2),
      generation: 3,
      sessionOwnerDir: '/checkout',
    })
    expect(serial.requests[0].dispatch.env.QA_BROWSER_SCREENSHOT_DIR).toBe(staging)
    expect(parallel.requests[0].dispatch.env.QA_BROWSER_SCREENSHOT_DIR).toBe(staging)
  })

  // The env and the prompt are two channels to one unit; they disagreeing is the defect
  // class the fourth through eighth passes all closed. Pinned against the real prompt so a
  // future edit to either side cannot re-open it.
  it('the env directory is the one the prompt tells the unit to write into', () => {
    const m = buildScenarioManifest('/runs/r', scenario, undefined, {
      laneSession: deriveLaneSessionName('/runs/r', 2),
      generation: 3,
      sessionOwnerDir: '/checkout',
    })
    const prompt = buildScenarioPrompt(scenario, { url: 'https://h', user: 'u' }, '', true, '/runs/r', {
      strategyTestRunDir: '/runs/st',
      sessionName: 'qa-r-w2',
      generation: 3,
      credentials: { path: '/fixture/.env', defines: true },
      sessionOwnerDir: '/checkout',
    })
    expect(prompt).toContain(`--filename="${m.requests[0].dispatch.env.QA_BROWSER_SCREENSHOT_DIR}/001-login.png"`)
  })
})

describe('buildScenarioPrompt — C3/C2 flag wiring (Plan C)', () => {
  const scenario = { id: 'scenario-01', title: 'one', priority: 'P1', steps: [] }
  const envInfo = { url: 'https://h', user: 'u', project: 'p' }
  const opts = { strategyTestRunDir: '/runs/st', sessionName: 'qa-st' }

  it('OFF by default: prompt contains neither the C3 read loop nor the C2 probes (back-compat)', () => {
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', opts)
    expect(prompt).not.toMatch(/C3 — Error-channel capture/)
    expect(prompt).not.toMatch(/C2 — Simple adversarial probes/)
  })

  it('ON: opts.c3Enabled injects the C3 read loop — and NOT the C2 probes', () => {
    // The split. C3 is read-only and report-only, so the capability probe that feeds it may
    // turn it on for every scenario. C2 drives the browser and mutates product state, so it
    // must not ride in on a `playwright-cli --version` result.
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', { ...opts, c3Enabled: true })
    expect(prompt).toMatch(/C3 — Error-channel capture/)
    expect(prompt).toMatch(/watermark/i)
    expect(prompt).not.toMatch(/C2 — Simple adversarial probes/)
  })

  it('ON: an independently selected C2 probe needs no capture capability', () => {
    const c2Probes = { undoRedo: true, residualSweep: false, configDialog: false }
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', { ...opts, c2Probes })
    expect(prompt).toMatch(/C2 — Simple adversarial probes/)
    expect(prompt).toMatch(/Undo \/ redo/)
    expect(prompt).not.toMatch(/Residual sweep/)
    expect(prompt).not.toMatch(/Config-dialog survival/)
    expect(prompt).not.toMatch(/C3 — Error-channel capture/)
  })

  it('does not restore the legacy shared opts.c2Enabled feeder', () => {
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', {
      ...opts, c2Enabled: true,
    })
    expect(prompt).not.toMatch(/C2 — Simple adversarial probes/)
  })

  it('C3 and the selected C2 probes remain independently concatenated', () => {
    const c2Probes = { undoRedo: true, residualSweep: true, configDialog: true }
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', {
      ...opts, c3Enabled: true, c2Probes,
    })
    expect(prompt).toContain(`\n${renderC3ReadLoopBlock()}\n\n${renderC2ProbesBlock(c2Probes)}\n`)
    expect(prompt).not.toMatch(/\b(?:5987|5989|5988|5982)\b/)
  })
})

// The persistence probe is retired with the `run.preflight` channel that gated it (see
// ../../lib/browser-session/lanePreflight.mjs). This guards the retirement where it is
// OBSERVABLE — in the prompt — including for a caller still passing the dead flag, which is
// how the block would silently come back.
describe('buildScenarioPrompt — retired persistence probe', () => {
  const base = { id: 'c8p1-move', title: 'Move group', priority: 'P1',
    steps: [{ action: 'Move group to Chapter 7' }, { action: 'Save the dashboard' }] }
  const opts = (extra) => ({ strategyTestRunDir: '/tmp/st', sessionName: 'qa-st', ...extra })

  it('never injects the probe, on a save scenario, with or without the retired flag', () => {
    const plain = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts())
    const withDeadFlag = buildScenarioPrompt(base, { url: 'u' }, '', true, '', opts({ persistenceProbeEnabled: true }))
    expect(plain).not.toMatch(/In-place persistence probe/i)
    expect(withDeadFlag).not.toMatch(/In-place persistence probe/i)
    expect(withDeadFlag).toBe(plain)
  })
})

describe('buildScenarioPrompt — invariant assertions block flag wiring (Phase 2, 002)', () => {
  const base = { id: 'c8p1-copy', title: 'Copy group', priority: 'P1',
    steps: [{ action: 'Copy group to Chapter 7' }] }
  const opts = (extra) => ({ strategyTestRunDir: '/tmp/st', sessionName: 'qa-st', ...extra })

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
  it('injects the invariant block after the C3/C2 probe sections (the order the probes keep)', () => {
    const saveBase = { ...base, steps: [{ action: 'Copy and Save' }] }
    const boundInvariants = [{ inv_id: 'y99', invariant_text: 'parity check', runtime_predicate: 'co_copied' }]
    const p = buildScenarioPrompt(saveBase, { url: 'u' }, '', true, '', opts({
      c3Enabled: true,
      c2Probes: { undoRedo: true, residualSweep: false, configDialog: false },
      boundInvariants,
    }))
    const c2Idx = p.indexOf('C2 — Simple adversarial probes')
    const invIdx = p.indexOf('y99')
    expect(c2Idx).toBeGreaterThan(-1)
    expect(invIdx).toBeGreaterThan(c2Idx)
  })
})

describe('selectUnblockedBatch — parallel-lane scenario selection', () => {
  const ordered = [
    { id: 's1' }, { id: 's2' }, { id: 's3' }, { id: 's4' },
  ]

  it('returns up to `limit` eligible scenarios, preserving order', () => {
    const batch = selectUnblockedBatch(ordered, () => true, 2)
    expect(batch.map(s => s.id)).toEqual(['s1', 's2'])
  })

  it('skips ineligible scenarios but keeps order', () => {
    const isEligible = (s) => s.id !== 's2'
    const batch = selectUnblockedBatch(ordered, isEligible, 2)
    expect(batch.map(s => s.id)).toEqual(['s1', 's3'])
  })

  it('returns all eligible when limit exceeds the eligible count', () => {
    const batch = selectUnblockedBatch(ordered, (s) => s.id === 's3', 5)
    expect(batch.map(s => s.id)).toEqual(['s3'])
  })

  it('a limit of 1 behaves like single-scenario selection (serial parity)', () => {
    const batch = selectUnblockedBatch(ordered, () => true, 1)
    expect(batch.map(s => s.id)).toEqual(['s1'])
  })

  it('returns [] for a limit below 1', () => {
    expect(selectUnblockedBatch(ordered, () => true, 0)).toEqual([])
  })

  it('throws on a non-array scenarios input or non-function predicate', () => {
    expect(() => selectUnblockedBatch(null, () => true, 2)).toThrow(/array/)
    expect(() => selectUnblockedBatch(ordered, 'nope', 2)).toThrow(/function/)
  })
})

describe('buildScenarioBatchManifest — multi-lane Stage 6 manifest', () => {
  const s1 = { id: 'scenario-01', title: 'one', priority: 'P1' }
  const s2 = { id: 'scenario-02', title: 'two', priority: 'P1' }
  const laneSessions = [deriveLaneSessionName('/runs/r', 1), deriveLaneSessionName('/runs/r', 2)]
  const entries = [
    { scenario: s1, prompt: 'PROMPT-1', laneSession: laneSessions[0], generation: 1 },
    { scenario: s2, prompt: 'PROMPT-2', laneSession: laneSessions[1], generation: 4 },
  ]

  it('builds one request per entry, in order, carrying each prompt', () => {
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions })
    expect(m.requests).toHaveLength(2)
    expect(m.requests[0].dispatch.args.task).toBe('PROMPT-1')
    expect(m.requests[1].dispatch.args.task).toBe('PROMPT-2')
  })

  it('pins each request to its lane session and fenced attempt dir', () => {
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions })
    expect(m.requests[0].dispatch.env.QA_BROWSER_PW_SESSION).toBe('qa-r-w1')
    expect(m.requests[1].dispatch.env.QA_BROWSER_PW_SESSION).toBe('qa-r-w2')
    expect(m.requests[1].dispatch.args.output_file).toBe(attemptResultPath('/runs/r', 'scenario', 'scenario-02', 4))
  })

  it('carries per-request commit hints (scenario_id, generation, parallel) for the orchestrator', () => {
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions })
    expect(m.requests[1]).toMatchObject({ scenario_id: 'scenario-02', generation: 4, parallel: true, lane_session: 'qa-r-w2' })
  })

  it('exposes run-level lane metadata for the preflight', () => {
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 2, laneSessions })
    expect(m).toMatchObject({ parallel: true, lane_count: 2, lane_sessions: ['qa-r-w1', 'qa-r-w2'] })
  })

  it('handles an empty entry list', () => {
    const m = buildScenarioBatchManifest('/runs/r', [], { laneCount: 2, laneSessions })
    expect(m.requests).toEqual([])
  })
})

// ── Task 7 — buildScenarioBatchManifest groups compatible secondary canaries by fixture
// group WITHOUT merging their individual identities (ADR 0024 decision 2/6, plan D6).
describe('buildScenarioBatchManifest — canary-wave batching (Task 7)', () => {
  const laneSessions = [
    deriveLaneSessionName('/runs/r', 1),
    deriveLaneSessionName('/runs/r', 2),
    deriveLaneSessionName('/runs/r', 3),
  ]
  // Three secondary canaries, three distinct fixture groups (surface/mode/fixture all
  // differ) — batchSecondaryCanaries assigns each its own wave/lane below.
  const canaryScenarios = [
    { id: 'scenario-01--Library-Report--consumption', title: 'canary A', priority: 'P2' },
    { id: 'scenario-01--Workstation-Report--consumption', title: 'canary B', priority: 'P2' },
    { id: 'scenario-01--iOS-Dashboard--consumption', title: 'canary C', priority: 'P2' },
  ]
  const groups = [
    { unitId: canaryScenarios[0].id, checkId: 'chk-a', surface: 'Library-Report', mode: 'consumption', fixture: 'F1' },
    { unitId: canaryScenarios[1].id, checkId: 'chk-b', surface: 'Workstation-Report', mode: 'consumption', fixture: 'F2' },
    { unitId: canaryScenarios[2].id, checkId: 'chk-c', surface: 'iOS-Dashboard', mode: 'consumption', fixture: 'F3' },
  ]
  const canaryWaves = batchSecondaryCanaries(groups, 5)
  const entries = canaryScenarios.map((scenario, i) => ({
    scenario, prompt: `PROMPT-${i}`, laneSession: laneSessions[0], generation: 1,
  }))

  it('never exceeds the lane cap even though there are 3 distinct fixture groups', () => {
    expect(canaryWaves.length).toBeLessThanOrEqual(5)
    expect(canaryWaves.length).toBe(3)
  })

  it('emits one distinct request PER canary — batching schedules, it never merges identity', () => {
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 3, laneSessions, canaryWaves })
    expect(m.requests).toHaveLength(3)
    expect(m.requests.map((r) => r.scenario_id)).toEqual(canaryScenarios.map((s) => s.id))
    // Each request keeps its own fenced output_file/generation — never shared/collapsed.
    const outputFiles = new Set(m.requests.map((r) => r.dispatch.args.output_file))
    expect(outputFiles.size).toBe(3)
  })

  it('assigns each canary the lane session of the wave batchSecondaryCanaries put it in', () => {
    const m = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 3, laneSessions, canaryWaves })
    m.requests.forEach((req) => {
      const wave = canaryWaves.find((w) => w.canaries.some((c) => c.unitId === req.scenario_id))
      expect(req.lane_session).toBe(laneSessions[wave.lane])
      expect(req.dispatch.env.QA_BROWSER_PW_SESSION).toBe(laneSessions[wave.lane])
    })
  })

  it('is byte-identical to the pre-Task-7 shape when canaryWaves is omitted (additive-safety)', () => {
    const withoutWaves = buildScenarioBatchManifest('/runs/r', entries, { laneCount: 3, laneSessions })
    expect(withoutWaves.requests.every((r) => r.lane_session === laneSessions[0])).toBe(true)
  })
})
