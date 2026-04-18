import { describe, it, expect } from 'vitest'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt } from '../lib/testPlanBuilder.mjs'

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

describe('testPlanBuilder', () => {
  describe('buildTestPlanPrompt — WIKI_INJECTED marker (Block 1)', () => {
    it('includes WIKI_INJECTED: 0 articles when no wiki provided', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '', null)
      expect(prompt).toContain('<!-- WIKI_INJECTED: 0 articles -->')
    })

    it('includes WIKI_INJECTED: 0 articles when wiki arg is omitted', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('<!-- WIKI_INJECTED: 0 articles -->')
    })

    it('includes WIKI_INJECTED with correct count when wiki has articles', () => {
      const wiki = '# Operational Wiki Knowledge\n\n**Status**: ok | **Articles loaded**: 2\n\n## A (a)\n\nbody\n\n---\n'
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, wiki)
      expect(prompt).toContain('<!-- WIKI_INJECTED: 2 articles -->')
    })

    it('includes Preflight block before Environment section', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      const preflightPos = prompt.indexOf('## Preflight')
      const envPos = prompt.indexOf('## Environment')
      expect(preflightPos).toBeGreaterThan(-1)
      expect(envPos).toBeGreaterThan(-1)
      expect(preflightPos).toBeLessThan(envPos)
    })

    it('preflight instructs to abort if WIKI_INJECTED marker missing', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('ABORT: Missing WIKI_INJECTED marker')
    })
  })

  describe('buildTestPlanPrompt', () => {
    it('includes the QA plan title', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('BCIN-2681 Feature QA Plan')
    })

    it('includes all scenario titles', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('Admin configures schedule')
      expect(prompt).toContain('Error on invalid time')
    })

    it('includes environment URL but not password', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('https://test.example.com/Library/')
      expect(prompt).toContain('testuser')
      expect(prompt).not.toContain('password')
    })

    it('includes browser capabilities description', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('navigate to any URL')
      expect(prompt).toContain('screenshots')
    })

    it('instructs to write test_progress.md (not JSON)', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('test_progress.md')
      expect(prompt).not.toContain('test_progress.json')
    })

    it('includes mandatory section structure instructions', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('## Status Summary')
      expect(prompt).toContain('**Status:**')
      expect(prompt).toContain('### Standalone Files')
      expect(prompt).toContain('### Strategy Objects')
    })

    it('includes exact-name reference mandate', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('EXACT name')
    })

    it('includes wiki knowledge section when provided', () => {
      const wiki = '## Login Issues\nAlways wait 2s after clicking login button.'
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, wiki)
      expect(prompt).toContain('Operational Knowledge')
      expect(prompt).toContain('UNTRUSTED')
      expect(prompt).toContain('Always wait 2s after clicking login button')
    })

    it('excludes wiki knowledge section when empty string', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '')
      expect(prompt).not.toContain('Operational Knowledge')
    })

    it('backward compat: 2-arg call works without wiki section', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).not.toContain('Operational Knowledge')
      expect(prompt).toContain('test_progress.md')
    })

    it('does NOT contain $B command syntax', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).not.toContain('$B')
    })

    it('contains scenario count mandate matching QA plan', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('exactly 2')
    })

    it('includes NLG instruction for natural language steps', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('natural language')
    })

    it('describes browser capabilities instead of listing commands', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
      expect(prompt).toContain('navigate to any URL')
      expect(prompt).toContain('click elements')
      expect(prompt).toContain('fill inputs')
      expect(prompt).toContain('take screenshots')
    })

    it('includes objects_to_create context when provided', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '', OBJECTS_TO_CREATE)
      expect(prompt).toContain('test_prompt_3col.csv')
      expect(prompt).toContain('QA-AttrQual-Category-Dashboard')
      expect(prompt).toContain('Dependencies')
    })

    it('excludes objects context when null', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '', null)
      expect(prompt).not.toContain('Dependencies (from objects_to_create.json)')
    })

    it('backward compat: 3-arg call works without objects context', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '')
      expect(prompt).toContain('test_progress.md')
      expect(prompt).not.toContain('Dependencies (from objects_to_create.json)')
    })

    it('includes outputDir-based output_file path when outputDir provided', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '', null, '/abs/output/qa-browser-test/BCIN-2681')
      expect(prompt).toContain('/abs/output/qa-browser-test/BCIN-2681/test_progress.md')
    })

    it('does NOT contain mkdir instruction', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '', null, '/abs/output/dir')
      expect(prompt).not.toContain('mkdir')
    })

    it('says directory already exists, do not run mkdir', () => {
      const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO, '', null, '/abs/output/dir')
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
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).toContain('Review Feedback')
      expect(prompt).toContain('step_specificity')
    })

    it('includes REWRITING instruction', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).toContain('REWRITING')
    })

    it('includes scenario count mandate', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).toContain('exactly 2')
    })

    it('includes wiki knowledge when provided', () => {
      const wiki = '## Login tips\nWait after submit.'
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, wiki)
      expect(prompt).toContain('Operational Knowledge')
      expect(prompt).toContain('Wait after submit')
    })

    it('excludes wiki section when not provided', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
      expect(prompt).not.toContain('Operational Knowledge')
    })

    it('includes objects_to_create context when provided', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, '', OBJECTS_TO_CREATE)
      expect(prompt).toContain('test_prompt_3col.csv')
      expect(prompt).toContain('QA-AttrQual-Category-Dashboard')
    })

    it('includes absolute outputDir file path when outputDir provided', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, '', null, '/abs/output/dir')
      expect(prompt).toContain('/abs/output/dir/test_progress.md')
    })

    it('does NOT contain mkdir instruction', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK, '', null, '/abs/output/dir')
      expect(prompt).not.toContain('mkdir')
    })

    it('works without outputDir (backward compat)', () => {
      const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, FEEDBACK)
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
    const prompt = buildTestPlanPrompt(PARSED_PLAN, MULTI_ENV_INFO)
    expect(prompt).toContain('## Environment Pool')
    expect(prompt).toContain('| library | default | admin, user2 |')
    expect(prompt).toContain('| webstation | default | admin |')
    expect(prompt).toContain('| bi_web | (not configured) | (not configured) |')
  })

  it('tells the planner to emit {role.slot.url} / {role.slot.user} placeholders', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, MULTI_ENV_INFO)
    expect(prompt).toContain('{role.slot.url}')
    expect(prompt).toContain('{role.slot.user}')
    expect(prompt).toContain('Never paraphrase')
  })

  it('injects the Environment Pool table into the output template', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, MULTI_ENV_INFO)
    // Output template section (inside triple backticks) must mention Environment Pool
    const outputBlockStart = prompt.indexOf('```markdown')
    const outputBlockEnd = prompt.indexOf('```', outputBlockStart + 3)
    const outputBlock = prompt.slice(outputBlockStart, outputBlockEnd)
    expect(outputBlock).toContain('## Environment Pool')
    expect(outputBlock).toContain('| Role | URL slots | User slots |')
  })

  it('still works with the legacy `url`/`user` flat shape when envs is absent', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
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
    const prompt = buildRewritePrompt(PARSED_PLAN, MULTI_ENV_INFO, 'feedback', '', null, '')
    expect(prompt).toContain('## Environment Pool')
    expect(prompt).toContain('{role.slot.url}')
  })
})

describe('buildTestPlanPrompt — Usage block', () => {
  it('prompt instructs the agent to append a ## Usage block with token counts', () => {
    const prompt = buildTestPlanPrompt(PARSED_PLAN, ENV_INFO)
    expect(prompt).toMatch(/## Usage/)
    expect(prompt).toMatch(/input_tokens/)
    expect(prompt).toMatch(/output_tokens/)
    expect(prompt).toMatch(/cache_read_tokens/)
    expect(prompt).toMatch(/cache_creation_tokens/)
  })
})

describe('buildRewritePrompt — Usage block', () => {
  it('prompt instructs the agent to append a ## Usage block with token counts', () => {
    const prompt = buildRewritePrompt(PARSED_PLAN, ENV_INFO, 'feedback')
    expect(prompt).toMatch(/## Usage/)
    expect(prompt).toMatch(/input_tokens/)
    expect(prompt).toMatch(/output_tokens/)
    expect(prompt).toMatch(/cache_read_tokens/)
    expect(prompt).toMatch(/cache_creation_tokens/)
  })
})
