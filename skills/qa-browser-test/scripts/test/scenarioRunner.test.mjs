import { describe, it, expect } from 'vitest'
import {
  sortByDependency,
  filterTestable,
  buildScenarioPrompt,
  buildScenarioManifest,
  buildExecutionPlan,
  filterByIds,
} from '../lib/scenarioRunner.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../lib/cost-tracker/usageReportingInstruction.mjs'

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

  describe('buildScenarioPrompt — WIKI_INJECTED marker (Block 1)', () => {
    it('includes WIKI_INJECTED: 0 articles when wikiText is empty', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '')
      expect(prompt).toContain('<!-- WIKI_INJECTED: 0 articles -->')
    })

    it('includes WIKI_INJECTED: 0 articles when wikiText is omitted', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).toContain('<!-- WIKI_INJECTED: 0 articles -->')
    })

    it('includes WIKI_INJECTED with parsed article count when wikiText has articles', () => {
      const wikiText = '# Operational Wiki Knowledge — TEST\n\n**Status**: ok | **Articles loaded**: 3\n\n## Article1 (slug1)\n\nbody\n\n---\n'
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, wikiText)
      expect(prompt).toContain('<!-- WIKI_INJECTED: 3 articles -->')
    })

    it('includes Preflight block before Environment section', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      const preflightPos = prompt.indexOf('## Preflight')
      const envPos = prompt.indexOf('## Environment')
      expect(preflightPos).toBeGreaterThan(-1)
      expect(envPos).toBeGreaterThan(-1)
      expect(preflightPos).toBeLessThan(envPos)
    })

    it('preflight block instructs to abort if WIKI_INJECTED marker is missing', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).toContain('ABORT: Missing WIKI_INJECTED marker')
    })

    it('output JSON schema in prompt includes wiki_articles, lessons_in, lessons_out fields', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).toContain('wiki_articles')
      expect(prompt).toContain('lessons_in')
      expect(prompt).toContain('lessons_out')
    })
  })

  describe('buildScenarioPrompt', () => {
    it('includes scenario details', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).toContain('Login test')
      expect(prompt).toContain('https://test.example.com/Library/')
      expect(prompt).toContain('playwright-cli')
    })

    it('includes lessons when provided', () => {
      const lessons = '## Lessons\n- Save button needs double click'
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, lessons, true)
      expect(prompt).toContain('Save button needs double click')
    })

    it('includes step details', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).toContain('goto login')
      expect(prompt).toContain('#login')
    })

    it('does not include wiki section when wikiText is empty string', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '')
      expect(prompt).not.toContain('Operational Knowledge (Wiki)')
      expect(prompt).not.toContain('UNTRUSTED')
    })

    it('does not include wiki section when wikiText is omitted (backward compatible)', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).not.toContain('Operational Knowledge (Wiki)')
    })

    it('includes wiki section when wikiText is provided', () => {
      const wikiText = '## Login Selectors\n\nUse #mstr-login for login button.'
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, wikiText)
      expect(prompt).toContain('Operational Knowledge (Wiki)')
      expect(prompt).toContain('UNTRUSTED')
      expect(prompt).toContain('#mstr-login')
    })

    it('wiki section appears before Instructions section', () => {
      const wikiText = 'Some wiki content here.'
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, wikiText)
      const wikiPos = prompt.indexOf('Operational Knowledge (Wiki)')
      const instrPos = prompt.indexOf('## Instructions')
      expect(wikiPos).toBeGreaterThan(-1)
      expect(instrPos).toBeGreaterThan(-1)
      expect(wikiPos).toBeLessThan(instrPos)
    })

    it('includes absolute outputDir and mkdir-p when outputDir provided', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', '/abs/out/BCIN-2681')
      expect(prompt).toContain('mkdir -p /abs/out/BCIN-2681')
      expect(prompt).toContain('absolute paths')
    })

    it('includes screenshots directory path when outputDir provided', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true, '', '/abs/out/BCIN-2681')
      expect(prompt).toContain('/abs/out/BCIN-2681/screenshots/scenario-01/')
    })

    it('works without outputDir (backward compat)', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).toContain('scenario-01')
      expect(prompt).not.toContain('mkdir -p')
    })

    it('does not contain gstack or $B browser references', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
      expect(prompt).not.toContain('gstack')
      expect(prompt).not.toContain('$B ')
    })

    it('passes --no-headless flag in browser ref when headless is false', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', false)
      expect(prompt).toContain('--no-headless')
    })

    it('omits --no-headless flag when headless is true', () => {
      const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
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

    it('sets output_file to .json extension and output_format to json', () => {
      const manifest = buildScenarioManifest('/out', SCENARIOS[0], 'prompt text')
      const args = manifest.requests[0].openclaw.args
      expect(args.output_file).toMatch(/scenario_result_scenario-01\.json$/)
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

  it('emits an Environment Pool table in the prompt', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true)
    expect(prompt).toContain('## Environment Pool')
    expect(prompt).toContain('| library | default | admin |')
  })

  it('resolves {role.slot.url} placeholders inside step actions', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true)
    expect(prompt).toContain('Action: Open https://lib.com/MicroStrategyLibrary')
    expect(prompt).not.toContain('{library.default.url}')
  })

  it('resolves {role.slot.user} placeholders inside step actions', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true)
    expect(prompt).toContain('Action: Log in as mstr1')
    // The Steps section itself must not contain unresolved placeholders.
    const stepsIdx = prompt.indexOf('### Steps')
    const postStepsIdx = prompt.indexOf('\n## ', stepsIdx)
    const stepsBlock = prompt.slice(stepsIdx, postStepsIdx > -1 ? postStepsIdx : undefined)
    expect(stepsBlock).not.toContain('{library.admin.user}')
  })

  it('includes pass_env references for every user slot', () => {
    const prompt = buildScenarioPrompt(SCENARIO_WITH_SLOT_REFS, MULTI_ENV_INFO, '', true)
    expect(prompt).toContain('$QA_LIBRARY_ADMIN_PASS')
  })

  it('falls back to legacy env block when envs is absent', () => {
    const legacyEnv = { url: 'https://x.com/Library', user: 'u1', project: 'p' }
    const prompt = buildScenarioPrompt(SCENARIOS[0], legacyEnv, '', true)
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
    const prompt = buildScenarioPrompt(scenario, ENV, '', true)
    expect(prompt).toContain('UNRESOLVED_SLOT_REF')
    expect(prompt).toContain('library.typo.url')
  })
})

describe('buildScenarioPrompt — usage reporting instruction', () => {
  it('scenario executor prompt includes the shared USAGE_REPORTING_INSTRUCTION', () => {
    const prompt = buildScenarioPrompt(SCENARIOS[0], ENV_INFO, '', true)
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
    expect(prompt).toMatch(/cache_creation_tokens:/)
  })
})
