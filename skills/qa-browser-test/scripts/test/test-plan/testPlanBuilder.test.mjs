import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt, buildTestPlanPromptV2 } from '../../lib/test-plan/testPlanBuilder.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'

const HERE_TPB = dirname(fileURLToPath(import.meta.url))
const matrixFixture = () => JSON.parse(readFileSync(join(HERE_TPB, '..', 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8'))

const PARSED_PLAN = {
  title: 'BCIN-2681 Feature QA Plan',
  categories: ['EndToEnd', 'Error Handling'],
  scenarios: [
    {
      id: 'scenario-01',
      title: 'Admin configures schedule',
      category: 'EndToEnd',
      subcategory: 'Admin Flow',
      priority: 'P1',
      steps: [
        { action: 'Login as admin', expected: 'Access granted' },
        { action: 'Set banner message', expected: 'Field accepts text' },
      ],
      rawText: 'Admin configures schedule...',
    },
    {
      id: 'scenario-02',
      title: 'Error on invalid time',
      category: 'Error Handling',
      subcategory: 'Validation',
      priority: 'P1',
      steps: [{ action: 'Set end before start', expected: 'Error shown' }],
      rawText: 'Error on invalid time...',
    },
  ],
}

const ENV_INFO = {
  url: 'https://test.example.com/Library/',
  user: 'testuser',
  project: 'BCIN-2681',
}

const OBJECTS_TO_CREATE = {
  standalone_files: [
    {
      name: 'test_prompt_3col.csv',
      target_path: 'test-data/test_prompt_3col.csv',
      format: 'csv',
      creation_spec: { columns: ['year', 'month', 'day'], rows: [['2024', '01', '01']] },
      when_to_use: 'Scenarios 01 and 02 import this to test 3-column prompt values.',
      scenarios: ['scenario-01', 'scenario-02'],
      created: false,
    },
  ],
  strategy_objects: [
    {
      name: 'QA-AttrQual-Category-Dashboard',
      object_type: 'dashboard',
      target_location: '/Shared Reports/BCIN-2681/',
      when_to_use: 'Used by scenario-01 for category attribute import.',
      creation_steps: 'Create dashboard with category attribute import grid.',
      scenarios: ['scenario-01'],
      env_info: {},
      created: false,
    },
  ],
}

const OPTS = { strategyTestRunDir: '/runs/test-run' }

describe('buildTestPlanPrompt / buildRewritePrompt — strategy-test preamble', () => {
  const PARSED = { title: 'Plan', scenarios: [{ id: 'scenario-01', title: 'X', priority: 'P1', category: 'C', subcategory: 'S', steps: [{ action: 'a', expected: 'e' }] }] }
  const ENV = { url: 'https://e', user: 'u', project: 'P' }

  it('buildTestPlanPrompt embeds the strategy-test preamble', () => {
    const out = buildTestPlanPrompt(PARSED, ENV, { strategyTestRunDir: '/runs/abc' }, null, '/run/x')
    expect(out).toContain('Read `skills/strategy-test/SKILL.md`')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('buildRewritePrompt embeds the strategy-test preamble', () => {
    const out = buildRewritePrompt(PARSED, ENV, 'feedback text', { strategyTestRunDir: '/runs/abc' }, null, '/run/x')
    expect(out).toContain('Read `skills/strategy-test/SKILL.md`')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('buildTestPlanPrompt throws when strategyTestRunDir is missing', () => {
    expect(() => buildTestPlanPrompt(PARSED, ENV, {}, null, '/run/x')).toThrow(/strategyTestRunDir/)
  })

  it('buildRewritePrompt throws when strategyTestRunDir is missing', () => {
    expect(() => buildRewritePrompt(PARSED, ENV, 'feedback', {}, null, '/run/x')).toThrow(/strategyTestRunDir/)
  })
})

describe('testPlanBuilder', () => {
  describe('buildTestPlanPrompt', () => {
    it('includes the QA plan title', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('BCIN-2681 Feature QA Plan')
    })

    it('includes all scenario titles', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('Admin configures schedule')
      expect(prompt).toContain('Error on invalid time')
    })

    it('includes environment URL but not password', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('https://test.example.com/Library/')
      expect(prompt).toContain('testuser')
      expect(prompt).not.toContain('password')
    })

    it('includes browser capabilities description', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('navigate to any URL')
      expect(prompt).toContain('screenshots')
    })

    it('instructs to write test_progress.md (not JSON)', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('test_progress.md')
      expect(prompt).not.toContain('test_progress.json')
    })

    it('includes mandatory section structure instructions', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('## Status Summary')
      expect(prompt).toContain('**Status:**')
      expect(prompt).toContain('### Standalone Files')
      expect(prompt).toContain('### Strategy Objects')
    })

    it('includes exact-name reference mandate', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('EXACT name')
    })

    it('does NOT contain $B command syntax', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).not.toContain('$B')
    })

    it('contains scenario count mandate matching QA plan', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('exactly 2')
    })

    it('includes NLG instruction for natural language steps', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('natural language')
    })

    it('describes browser capabilities instead of listing commands', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).toContain('navigate to any URL')
      expect(prompt).toContain('click elements')
      expect(prompt).toContain('fill inputs')
      expect(prompt).toContain('take screenshots')
    })

    it('includes objects_to_create context when provided', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, OBJECTS_TO_CREATE)
      expect(prompt).toContain('test_prompt_3col.csv')
      expect(prompt).toContain('QA-AttrQual-Category-Dashboard')
      expect(prompt).toContain('Dependencies')
    })

    it('excludes objects context when null', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
      expect(prompt).not.toContain('Dependencies (from objects_to_create.json)')
    })

    it('includes outputDir-based output_file path when outputDir provided', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null, '/abs/output/qa-browser-test/BCIN-2681')
      expect(prompt).toContain('/abs/output/qa-browser-test/BCIN-2681/test_progress.md')
    })

    it('does NOT contain mkdir instruction', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null, '/abs/output/dir')
      expect(prompt).not.toContain('mkdir')
    })

    it('says directory already exists, do not run mkdir', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null, '/abs/output/dir')
      expect(prompt).toContain('already exists')
      expect(prompt).toContain('do not')
    })
  })

  describe('buildTestPlanManifest', () => {
    it('returns a spawn manifest with markdown request only', () => {
      const prompt = 'test prompt'
      const manifest = buildTestPlanManifest('/output/dir', prompt)
      expect(manifest).toHaveProperty('requests')
      expect(manifest.requests).toHaveLength(1)

      const req = manifest.requests[0]
      expect(req.dispatch.args.label).toBe('test-plan-md')
      expect(req.dispatch.agentName).toBe('qa-test-planner')
      expect(req.dispatch.args.output_format).toBe('markdown')
    })

    it('sets output file path for test_progress.md', () => {
      const manifest = buildTestPlanManifest('/out/BCIN-1234', 'prompt')
      expect(manifest.requests[0].dispatch.args.output_file).toContain('test_progress.md')
      expect(manifest.requests[0].dispatch.args.output_file).not.toContain('test_progress.json')
    })
  })

  describe('buildRewritePrompt', () => {
    const FEEDBACK = `## Review Feedback (Score: 5.2 — FAIL)

### Failing Criteria

**step_specificity** (score: 4/10): Steps too vague, no selector hints
**environment_accuracy** (score: 5/10): URL path incorrect for 2 scenarios`

    it('includes feedback section', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, OPTS)
      expect(prompt).toContain('Review Feedback')
      expect(prompt).toContain('step_specificity')
    })

    it('includes REWRITING instruction', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, OPTS)
      expect(prompt).toContain('REWRITING')
    })

    it('includes scenario count mandate', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, OPTS)
      expect(prompt).toContain('exactly 2')
    })

    it('includes objects_to_create context when provided', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, OPTS, OBJECTS_TO_CREATE)
      expect(prompt).toContain('test_prompt_3col.csv')
      expect(prompt).toContain('QA-AttrQual-Category-Dashboard')
    })

    it('includes absolute outputDir file path when outputDir provided', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, OPTS, null, '/abs/output/dir')
      expect(prompt).toContain('/abs/output/dir/test_progress.md')
    })

    it('does NOT contain mkdir instruction', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, OPTS, null, '/abs/output/dir')
      expect(prompt).not.toContain('mkdir')
    })

    it('works without outputDir (backward compat)', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, OPTS)
      expect(prompt).toContain('test_progress.md')
    })
  })
})

describe('buildTestPlanPrompt — multi-env (envs shape)', () => {
  const MULTI_ENV_INFO = {
    envs: {
      library: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary' },
        users: {
          admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' },
          user2: { user: 'user2', pass_env: 'QA_LIBRARY_USER2_PASS' },
        },
      },
      webstation: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary/apps/admin-modeling' },
        users: { admin: { user: 'mstr1', pass_env: 'QA_WEBSTATION_ADMIN_PASS' } },
      },
    },
    project: 'BCIN-2681',
  }

  it('emits an Environment Pool context block naming all configured slots', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, MULTI_ENV_INFO, OPTS)
    expect(prompt).toContain('## Environment Pool')
    expect(prompt).toContain('| library | default | admin, user2 |')
    expect(prompt).toContain('| webstation | default | admin |')
    expect(prompt).toContain('| bi_web | (not configured) | (not configured) |')
  })

  it('tells the planner to emit {role.slot.url} / {role.slot.user} placeholders', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, MULTI_ENV_INFO, OPTS)
    expect(prompt).toContain('{role.slot.url}')
    expect(prompt).toContain('{role.slot.user}')
    expect(prompt).toContain('Never paraphrase')
  })

  it('injects the Environment Pool table into the output template', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, MULTI_ENV_INFO, OPTS)
    // Output template section (inside triple backticks) must mention Environment Pool
    const outputBlockStart = prompt.indexOf('```markdown')
    const outputBlockEnd = prompt.indexOf('```', outputBlockStart + 3)
    const outputBlock = prompt.slice(outputBlockStart, outputBlockEnd)
    expect(outputBlock).toContain('## Environment Pool')
    expect(outputBlock).toContain('| Role | URL slots | User slots |')
  })

  it('still works with the legacy `url`/`user` flat shape when envs is absent', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS)
    expect(prompt).toContain('## Environment')
    expect(prompt).toContain('- URL: https://test.example.com/Library/')
    expect(prompt).not.toContain('## Environment Pool')
  })
})

describe('buildRewritePrompt — multi-env', () => {
  const MULTI_ENV_INFO = {
    envs: {
      library: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary' },
        users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } },
      },
    },
    project: 'BCIN-2681',
  }

  it('inherits the Environment Pool block and slot-ref rules', () => {
    const prompt = buildRewritePrompt(PARSED_PLAN, MULTI_ENV_INFO, 'feedback', OPTS, null, '')
    expect(prompt).toContain('## Environment Pool')
    expect(prompt).toContain('{role.slot.url}')
  })
})

const parsedPlan = { title: 'BCED-4819', scenarios: [] }

describe('formatObjectsContext — matrix branch (via buildTestPlanPrompt)', () => {
  it('emits a DB1 build inventory grouped by chapter → page', () => {
    const prompt = buildTestPlanPrompt(parsedPlan, { project: 'BCED-4819' }, { strategyTestRunDir: '/st' }, matrixFixture(), '')
    expect(prompt).toContain('## DB1 Build Inventory')
    expect(prompt).toContain('QA-BCED4819-TestBench')
    expect(prompt).toMatch(/Chapter 1.*Element \/ Value Filter/s)
    expect(prompt).toContain('1.1') // page id
    expect(prompt).toContain('S1_1')
    // it does NOT emit the legacy flat tables for a matrix file
    expect(prompt).not.toContain('### Standalone Files')
  })
  it('legacy objects_to_create still renders the two flat tables', () => {
    const legacy = { strategy_objects: [{ name: 'A', object_type: 'dashboard', when_to_use: 'x' }], standalone_files: [] }
    const prompt = buildTestPlanPrompt(parsedPlan, { project: 'X' }, { strategyTestRunDir: '/st' }, legacy, '')
    expect(prompt).toContain('### Strategy Objects')
    expect(prompt).toContain('| A | dashboard | x |')
  })
})

describe('buildTestPlanPrompt — matrix expansion wiring (Task 2.2)', () => {
  const MATRIX_SCENARIO = {
    id: 'scenario-01',
    title: 'Sort a metric on the column axis',
    category: 'Core Functional Flows',
    subcategory: 'Column-axis metric sort',
    priority: 'P1',
    steps: [{ action: 'Open the sort editor', expected: 'Dialog opens' }],
    matrix: [
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Workstation-Report', mode: 'authoring' },
      { surface: 'iOS-Dashboard', mode: 'consumption' },
    ],
    rawText: '',
  }
  const PARSED_WITH_MATRIX = { title: 'Advanced Sort', scenarios: [MATRIX_SCENARIO] }

  it('emits a Manual Execution section listing non-browser matrix units, marked execution: manual', () => {
    const prompt = buildTestPlanPrompt(PARSED_WITH_MATRIX, ENV_INFO, OPTS, null)
    expect(prompt).toContain('## Manual Execution')
    expect(prompt).toContain('Workstation-Report')
    expect(prompt).toContain('iOS-Dashboard')
    expect(prompt).toContain('execution: manual')
  })

  it('does not list browser-executable surfaces in the Manual Execution table', () => {
    const prompt = buildTestPlanPrompt(PARSED_WITH_MATRIX, ENV_INFO, OPTS, null)
    const start = prompt.indexOf('## Manual Execution')
    const section = prompt.slice(start, start + 500)
    expect(section).not.toContain('Library-Report')
  })

  it('instructs the planner to never dispatch manual units to a browser lane', () => {
    const prompt = buildTestPlanPrompt(PARSED_WITH_MATRIX, ENV_INFO, OPTS, null)
    expect(prompt).toMatch(/never.*dispatch(ed)?.*browser lane/i)
  })

  it('a scenario with no matrix produces an empty (none) Manual Execution section (backward compatible)', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
    expect(prompt).toContain('## Manual Execution')
    expect(prompt).toContain('(none)')
  })

  it('keeps the "exactly N scenario sections" mandate scoped to QA-plan scenarios, unaffected by matrix expansion', () => {
    const prompt = buildTestPlanPrompt(PARSED_WITH_MATRIX, ENV_INFO, OPTS, null)
    expect(prompt).toContain('exactly 1')
  })

  it('surfaces the per-surface execution-unit breakdown inline in the scenario summary context', () => {
    const prompt = buildTestPlanPrompt(PARSED_WITH_MATRIX, ENV_INFO, OPTS, null)
    expect(prompt).toContain('Library-Report/authoring → browser')
    expect(prompt).toContain('Workstation-Report/authoring → manual')
  })
})

describe('buildRewritePrompt — matrix expansion wiring (Task 2.2)', () => {
  const MATRIX_SCENARIO = {
    id: 'scenario-01', title: 'X', category: 'C', subcategory: 'S', priority: 'P1',
    steps: [{ action: 'a', expected: 'e' }],
    matrix: [{ surface: 'Android-Dashboard', mode: 'consumption' }],
  }
  const PARSED = { title: 'Plan', scenarios: [MATRIX_SCENARIO] }

  it('also emits the Manual Execution section on rewrite', () => {
    const prompt = buildRewritePrompt(PARSED, ENV_INFO, 'feedback', OPTS)
    expect(prompt).toContain('## Manual Execution')
    expect(prompt).toContain('Android-Dashboard')
  })
})

// Task 2.2b (plan amendment): Common Setup refs are resolved to concrete
// steps before the prompt template renders, so the qa-test-planner subagent
// never sees an unresolved `From Common Setup CS-N …` reference.
describe('buildTestPlanPrompt — Common Setup resolution (Task 2.2b)', () => {
  const COMMON_SETUP = [
    {
      id: 'CS-1',
      steps: [
        { action: 'Sign in as {library.default.user}', expected: '' },
        { action: 'Navigate to {library.default.url}', expected: '' },
      ],
    },
  ]
  const SCENARIO_WITH_REF = {
    id: 'scenario-01', title: 'Sort a column', category: 'C', subcategory: 'S', priority: 'P1',
    steps: [
      { action: 'From Common Setup CS-1', expected: '' },
      { action: 'Click the sort icon', expected: 'Sort menu opens' },
    ],
  }
  const SCENARIO_WITH_UNKNOWN_REF = {
    id: 'scenario-02', title: 'Unresolvable', category: 'C', subcategory: 'S', priority: 'P1',
    steps: [{ action: 'From Common Setup CS-9', expected: '' }],
  }
  const SCENARIO_NO_REF = {
    id: 'scenario-01', title: 'Sort a column', category: 'C', subcategory: 'S', priority: 'P1',
    steps: [{ action: 'Open the report', expected: 'Report opens' }],
  }
  const COMMON_SETUP_WITH_EMPTY_BLOCK = [...COMMON_SETUP, { id: 'CS-3', steps: [] }]
  const SCENARIO_WITH_EMPTY_BLOCK_REF = {
    id: 'scenario-03', title: 'Empty block ref', category: 'C', subcategory: 'S', priority: 'P1',
    steps: [{ action: 'From Common Setup CS-3', expected: 'Ready to proceed' }],
  }

  it('inlines the referenced Common Setup steps into the scenario summary instead of the raw reference', () => {
    const parsedPlan = { title: 'Plan', scenarios: [SCENARIO_WITH_REF], commonSetup: COMMON_SETUP }
    const prompt = buildTestPlanPrompt(parsedPlan, ENV_INFO, OPTS, null)
    expect(prompt).toContain('Sign in as {library.default.user}')
    expect(prompt).toContain('Navigate to {library.default.url}')
    expect(prompt).not.toContain('From Common Setup CS-1')
  })

  it('surfaces a visible warning for an unknown Common Setup ref and keeps the step verbatim (never dropped, never a crash)', () => {
    const parsedPlan = { title: 'Plan', scenarios: [SCENARIO_WITH_UNKNOWN_REF], commonSetup: COMMON_SETUP }
    expect(() => buildTestPlanPrompt(parsedPlan, ENV_INFO, OPTS, null)).not.toThrow()
    const prompt = buildTestPlanPrompt(parsedPlan, ENV_INFO, OPTS, null)
    expect(prompt).toContain('From Common Setup CS-9')
    expect(prompt).toMatch(/CS-9/)
    expect(prompt.toLowerCase()).toContain('unresolved')
  })

  it('surfaces a visible warning for a ref to an existing-but-empty Common Setup block and keeps the step + its expected text verbatim (PR #317 review finding — never a silent zero-step resolution)', () => {
    const parsedPlan = { title: 'Plan', scenarios: [SCENARIO_WITH_EMPTY_BLOCK_REF], commonSetup: COMMON_SETUP_WITH_EMPTY_BLOCK }
    expect(() => buildTestPlanPrompt(parsedPlan, ENV_INFO, OPTS, null)).not.toThrow()
    const prompt = buildTestPlanPrompt(parsedPlan, ENV_INFO, OPTS, null)
    expect(prompt).toContain('From Common Setup CS-3')
    expect(prompt).toContain('Ready to proceed')
    expect(prompt.toLowerCase()).toContain('unresolved')
  })

  it('is byte-identical for a scenario with no Common Setup refs, whether or not commonSetup is present (back-compat)', () => {
    const withoutBlocks = { title: 'Plan', scenarios: [SCENARIO_NO_REF] }
    const withBlocks = { title: 'Plan', scenarios: [SCENARIO_NO_REF], commonSetup: COMMON_SETUP }
    expect(buildTestPlanPrompt(withoutBlocks, ENV_INFO, OPTS, null))
      .toBe(buildTestPlanPrompt(withBlocks, ENV_INFO, OPTS, null))
  })

  it('renders identically to before this feature existed when parsedPlan.commonSetup is absent (legacy fixtures)', () => {
    // PARSED_PLAN has no `commonSetup` field at all — exercises every existing
    // caller/fixture that predates Task 2.2b.
    const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, OPTS, null)
    expect(prompt).toContain('Login as admin')
    expect(prompt).not.toContain('Unresolved Common Setup')
  })

  it('also resolves Common Setup refs on rewrite prompts', () => {
    const parsedPlan = { title: 'Plan', scenarios: [SCENARIO_WITH_REF], commonSetup: COMMON_SETUP }
    const prompt = buildRewritePrompt(parsedPlan, ENV_INFO, 'feedback', OPTS)
    expect(prompt).toContain('Sign in as {library.default.user}')
    expect(prompt).not.toContain('From Common Setup CS-1')
  })
})

// ── Task 4 — v2 Markdown projection ─────────────────────────────────────────
//
// buildTestPlanPromptV2 projects a Task-3 coverage_execution_manifest.json into
// a browser-executable test_progress.md prompt, keyed by execution_unit_id —
// coexists with (does not replace) the v1 buildTestPlanPrompt code path.

describe('v1 regression — buildTestPlanPrompt is unchanged by v2 support (Manual Execution snapshot)', () => {
  const MATRIX_SCENARIO = {
    id: 'scenario-01',
    title: 'Sort a metric on the column axis',
    category: 'Core Functional Flows',
    subcategory: 'Column-axis metric sort',
    priority: 'P1',
    steps: [{ action: 'Open the sort editor', expected: 'Dialog opens' }],
    matrix: [
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Workstation-Report', mode: 'authoring' },
      { surface: 'iOS-Dashboard', mode: 'consumption' },
    ],
    rawText: '',
  }
  const PARSED_WITH_MATRIX = { title: 'Advanced Sort', scenarios: [MATRIX_SCENARIO] }

  it('still renders `## Manual Execution` (never `## Unsupported Execution Units`) verbatim', () => {
    const prompt = buildTestPlanPrompt(PARSED_WITH_MATRIX, ENV_INFO, OPTS, null)
    const expectedSection = [
      '## Manual Execution',
      '',
      '| Scenario | Surface | Mode | Execution |',
      '| --- | --- | --- | --- |',
      '| scenario-01 — Sort a metric on the column axis | Workstation-Report | authoring | execution: manual |',
      '| scenario-01 — Sort a metric on the column axis | iOS-Dashboard | consumption | execution: manual |',
      '',
      '*These units are outside the browser-executable platform allowlist. They are ' +
      'visible and counted in coverage accounting but must never be written as `### scenario-NN` ' +
      'entries or dispatched to a browser lane — they are tested manually.*',
    ].join('\n')
    expect(prompt).toContain(expectedSection)
    expect(prompt).not.toContain('## Unsupported Execution Units')
  })

  it('does not carry any coverage_contract_version marker', () => {
    const prompt = buildTestPlanPrompt(PARSED_WITH_MATRIX, ENV_INFO, OPTS, null)
    expect(prompt).not.toContain('coverage_contract_version')
  })
})

describe('buildTestPlanPromptV2', () => {
  // scenario-04: authoring (master, browser) + consumption (secondary, browser) on
  // Library-Report, plus one non-browser Workstation-Report authoring row (->
  // unsupported unit) — same shape as manifestBuilder.test.mjs's fixture, reusing
  // 'scenario-04' so the execution-unit id matches the brief's worked example.
  const PARSED_PLAN_V2 = {
    scenarios: [
      {
        id: 'scenario-04',
        title: 'Metric data type formatting',
        priority: 'P1',
        matrix: [
          { surface: 'Library-Report', mode: 'authoring' },
          { surface: 'Library-Report', mode: 'consumption' },
          { surface: 'Workstation-Report', mode: 'authoring' },
        ],
        iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }],
      },
    ],
  }
  const OBJECTS_TO_CREATE_V2 = {
    standalone_files: [],
    strategy_objects: [
      { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] },
    ],
    iteration_fixture_bindings: [
      { source_scenario_id: 'scenario-04', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
      { source_scenario_id: 'scenario-04', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
    ],
  }

  function buildV2Manifest() {
    return buildManifest({
      parsedPlan: PARSED_PLAN_V2,
      objectsToCreate: OBJECTS_TO_CREATE_V2,
      envBuildIdentity: { env: 'test-env', build: '11.6.0700' },
      policy: {},
      contractVersion: 2,
    })
  }

  const V2_OPTS = { strategyTestRunDir: '/runs/test-run' }

  it('contains the coverage_contract_version marker', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('coverage_contract_version: 2')
  })

  it('emits an execution-unit heading keyed by execution_unit_id', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('scenario-04--Library-Report--authoring')
  })

  it('emits a **Checks:** block whose lines carry the manifest check_ids', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('**Checks:**')
    const masterChecks = manifest.checks.filter((c) => c.coverage_depth === 'master')
    expect(masterChecks.length).toBeGreaterThan(0)
    for (const check of masterChecks) {
      expect(prompt).toContain(check.check_id)
    }
  })

  it('emits an `## Unsupported Execution Units` section (never `## Manual Execution`)', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('## Unsupported Execution Units')
    expect(prompt).not.toContain('## Manual Execution')
    expect(prompt).toContain('Workstation-Report')
  })

  it('emits a **Depends on:** line naming the requires_artifact dependency', () => {
    const manifest = buildV2Manifest()
    expect(manifest.dependencies).toEqual([{
      from: 'scenario-04--Library-Report--authoring',
      to: 'scenario-04--Library-Report--consumption',
      type: 'requires_artifact',
    }])
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('**Depends on:**')
    expect(prompt).toMatch(/\*\*Depends on:\*\*[^\n]*scenario-04--Library-Report--authoring[^\n]*requires_artifact/)
  })

  it('emits **Coverage depth:** and **Fixture:** per unit', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('**Coverage depth:** master')
    expect(prompt).toContain('**Coverage depth:** secondary')
    expect(prompt).toContain('**Fixture:** QA-MetricType-Report')
  })

  it('emits a **Setup:** checkbox list per unit', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('**Setup:**')
    expect(prompt).toMatch(/\*\*Setup:\*\*\n1\. \[ \]/)
  })

  it('throws when opts.strategyTestRunDir is missing', () => {
    const manifest = buildV2Manifest()
    expect(() => buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, {})).toThrow(/strategyTestRunDir/)
  })

  it('includes outputDir-based output_file path when opts.outputDir is provided', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, { ...V2_OPTS, outputDir: '/abs/output/dir' })
    expect(prompt).toContain('/abs/output/dir/test_progress.md')
  })

  it('the "Unit count" mandate counts browser units, not source scenarios, when one scenario expands into multiple units', () => {
    // PARSED_PLAN_V2's scenario-04 expands to expected_counts.source_scenarios === 1
    // but expected_counts.browser_units === 2 (authoring + consumption on
    // Library-Report; the Workstation-Report authoring row is unsupported/manual).
    // The "you MUST write exactly N unit sections" mandate must match the browser
    // unit count, not the source-scenario count — otherwise the generated prompt
    // is internally self-contradictory.
    const manifest = buildV2Manifest()
    expect(manifest.expected_counts.source_scenarios).toBe(1)
    expect(manifest.expected_counts.browser_units).toBe(2)
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('you MUST write exactly 2 unit sections')
  })

  // Task 11 (plan-shared-context.md: "manifest owns identity/title/depth/fixture/
  // dependencies/check text ... summaries and aggregate snapshots are derived"):
  // the header buildProgressHeader renders is static/deterministic and never
  // carries a persisted Status Summary — that is computed at assembly time from
  // live unit/check statuses, never authored by the planner or baked into the
  // prompt template.
  it('never persists a Status Summary block — summaries are derived, not stored', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).not.toContain('## Status Summary')
    expect(prompt).not.toMatch(/^- Total:/m)
    expect(prompt).not.toMatch(/^- Pending:/m)
  })

  it('renders an exact-name Prerequisites summary when opts.objectsToCreate is supplied', () => {
    const manifest = buildV2Manifest()
    const objectsToCreate = { standalone_files: [], strategy_objects: [{ name: 'QA-MetricType-Report', object_type: 'report', when_to_use: 'x' }] }
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, { ...V2_OPTS, objectsToCreate })
    expect(prompt).toContain('## Prerequisites')
    expect(prompt).toContain('QA-MetricType-Report')
  })

  it('renders "(none)" Prerequisites when opts.objectsToCreate is omitted (back-compat)', () => {
    const manifest = buildV2Manifest()
    const prompt = buildTestPlanPromptV2(manifest, PARSED_PLAN_V2, ENV_INFO, V2_OPTS)
    expect(prompt).toMatch(/## Prerequisites\s*\n\s*\(none\)/)
  })
})

describe('buildTestPlanPromptV2 — multi-edge / multi-fixture rendering', () => {
  const V2_OPTS = { strategyTestRunDir: '/runs/test-run' }

  it('renders comma-joined **Depends on:** when a unit has 2 incoming edges (2 authoring units feeding 1 consumption unit)', () => {
    const manifest = {
      source_scenarios: [{ id: 'scenario-05', title: 'Two authoring sources feed one consumption unit' }],
      execution_units: [
        { id: 'scenario-05--Library-Report--authoring', source_scenario_id: 'scenario-05', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
        { id: 'scenario-05--Workstation-Report--authoring', source_scenario_id: 'scenario-05', surface: 'Workstation-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
        { id: 'scenario-05--Library-Dashboard--consumption', source_scenario_id: 'scenario-05', surface: 'Library-Dashboard', mode: 'consumption', kind: 'browser', coverage_depth: 'master' },
      ],
      checks: [],
      dependencies: [
        { from: 'scenario-05--Library-Report--authoring', to: 'scenario-05--Library-Dashboard--consumption', type: 'requires_artifact' },
        { from: 'scenario-05--Workstation-Report--authoring', to: 'scenario-05--Library-Dashboard--consumption', type: 'requires_artifact' },
      ],
      expected_counts: { source_scenarios: 1, browser_units: 3 },
      content_hash: 'test-hash',
    }
    const prompt = buildTestPlanPromptV2(manifest, { title: 'Plan' }, ENV_INFO, V2_OPTS)
    expect(prompt).toMatch(
      /\*\*Depends on:\*\* scenario-05--Library-Report--authoring \(requires_artifact\), scenario-05--Workstation-Report--authoring \(requires_artifact\)/
    )
  })

  it('renders comma-joined **Fixture:** when a unit\'s checks span 2 distinct fixtures (2 iterates dimensions)', () => {
    const manifest = {
      source_scenarios: [{ id: 'scenario-06', title: 'One unit, two fixture-bound dimensions' }],
      execution_units: [
        { id: 'scenario-06--Library-Report--authoring', source_scenario_id: 'scenario-06', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      ],
      checks: [
        { check_id: 'chk-1', unit_id: 'scenario-06--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
        { check_id: 'chk-2', unit_id: 'scenario-06--Library-Report--authoring', dimension: 'attribute-form', value: 'ID', fixture_name: 'QA-AttrForm-Report' },
      ],
      dependencies: [],
      expected_counts: { source_scenarios: 1, browser_units: 1 },
      content_hash: 'test-hash',
    }
    const prompt = buildTestPlanPromptV2(manifest, { title: 'Plan' }, ENV_INFO, V2_OPTS)
    expect(prompt).toContain('**Fixture:** QA-MetricType-Report, QA-AttrForm-Report')
  })
})

describe('required Library access policy legacy planning', () => {
  it('supports the existing v1 planner without injecting runtime display credentials', () => {
    expect(buildTestPlanPrompt({ title: 'Synthetic', scenarios: [] }, {
      library_execution_policy: 'required-five-ai-admin-v1',
    }, { strategyTestRunDir: '/tmp/synthetic' })).toContain('QA test plan builder')
  })
})
