import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt } from '../lib/testPlanBuilder.mjs'

const HERE_TPB = dirname(fileURLToPath(import.meta.url))
const matrixFixture = () => JSON.parse(readFileSync(join(HERE_TPB, 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8'))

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
    expect(out).toContain('Skill({skill:"strategy-test"})')
    expect(out).toContain('STRATEGY_TEST_RUN_DIR = /runs/abc')
    expect(out).not.toContain('WIKI_INJECTED')
  })

  it('buildRewritePrompt embeds the strategy-test preamble', () => {
    const out = buildRewritePrompt(PARSED, ENV, 'feedback text', { strategyTestRunDir: '/runs/abc' }, null, '/run/x')
    expect(out).toContain('Skill({skill:"strategy-test"})')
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
      expect(req.openclaw.args.label).toBe('test-plan-md')
      expect(req.openclaw.agentName).toBe('qa-test-planner')
      expect(req.openclaw.args.output_format).toBe('markdown')
    })

    it('sets output file path for test_progress.md', () => {
      const manifest = buildTestPlanManifest('/out/BCIN-1234', 'prompt')
      expect(manifest.requests[0].openclaw.args.output_file).toContain('test_progress.md')
      expect(manifest.requests[0].openclaw.args.output_file).not.toContain('test_progress.json')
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
