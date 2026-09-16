import { describe, it, expect } from 'vitest'
import { buildDepClassifierPrompt, buildDepClassifierManifest } from '../../lib/object-provisioning/depClassifierBuilder.mjs'
import { classifierStagingOutputPath } from '../../lib/object-provisioning/classifierPromotion.mjs'

const QA_PLAN_TEXT = `# BCED-4945 Feature QA Plan
- EndToEnd
  - Dashboard Testing
    - Verify import button on prompted dossier <P1>
      - Open the prompted dossier with category filter
        - Verify the prompt panel appears
    - Import CSV via dashboard <P2>
      - Upload a 3-column CSV file
        - Verify import succeeds
`

describe('buildDepClassifierPrompt — strategy-test preamble', () => {
  it('contains the "## Preflight" heading from strategyTestPreamble', () => {
    const prompt = buildDepClassifierPrompt(
      '## QA Plan\nscenario-01',
      'BCIN-1',
      '/run/abc',
      { strategyTestRunDir: '/runs/strategy/abc-123' },
    )
    expect(prompt).toContain('## Preflight')
    expect(prompt).toContain('Read `skills/strategy-test/SKILL.md`')
    expect(prompt).toContain('STRATEGY_TEST_RUN_DIR = /runs/strategy/abc-123')
  })

  it('does not embed any WIKI_INJECTED marker or wiki section', () => {
    const prompt = buildDepClassifierPrompt(
      '## QA Plan',
      'BCIN-1',
      '/run/abc',
      { strategyTestRunDir: '/runs/strategy/abc-123' },
    )
    expect(prompt).not.toContain('WIKI_INJECTED')
    expect(prompt).not.toContain('Operational Knowledge (Prior Runs)')
    expect(prompt).not.toContain('Articles loaded')
  })

  it('throws when strategyTestRunDir is missing', () => {
    expect(() => buildDepClassifierPrompt('plan', 'BCIN-1', '/run/abc', {}))
      .toThrow(/strategyTestRunDir/)
  })
})

describe('buildDepClassifierPrompt', () => {
  it('includes the QA plan text', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('BCED-4945 Feature QA Plan')
    expect(prompt).toContain('Verify import button on prompted dossier')
  })

  it('includes the issue key', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('BCED-4945')
  })

  it('includes the absolute staging output file path (Task 8 — never the legacy root path)', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/abs/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain(classifierStagingOutputPath('/abs/run/dir'))
    expect(prompt).not.toContain('/abs/run/dir/objects_to_create.json')
  })

  it('instructs to leave env_info empty for strategy objects', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('env_info')
    expect(prompt).toContain('{}')
  })

  it('mandates created: false for all entries', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('"created": false')
  })

  it('mandates target_path under test-data/', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('test-data/')
  })

  it('says the directory already exists — no mkdir', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('already exists')
    expect(prompt).not.toContain('mkdir')
  })

  it('includes examples of meaningful kebab-case file names', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('test_prompt_3col.csv')
  })

  it('includes examples of meaningful PascalCase strategy object names', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('QA-AttrQual-Category-Dashboard')
  })

  it('includes standalone_files and strategy_objects keys in schema', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('"standalone_files"')
    expect(prompt).toContain('"strategy_objects"')
  })

  it('mentions scenarios field for consuming scenario IDs', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('"scenarios"')
  })

  it('instructs to write ONLY valid JSON with no markdown', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('valid JSON')
    expect(prompt).not.toContain('markdown wrapping')
  })
})

describe('buildDepClassifierManifest', () => {
  it('returns a spawn manifest with qa-dep-classifier agent', () => {
    const manifest = buildDepClassifierManifest('/run/dir', 'test prompt')
    expect(manifest).toHaveProperty('requests')
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-dep-classifier')
  })

  it('sets output_file to the staging path under runDir (Task 8 — never the legacy root path)', () => {
    const manifest = buildDepClassifierManifest('/run/dir', 'test prompt')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(classifierStagingOutputPath('/run/dir'))
    expect(manifest.requests[0].dispatch.args.output_file).not.toBe('/run/dir/objects_to_create.json')
  })

  it('sets output_format to json', () => {
    const manifest = buildDepClassifierManifest('/run/dir', 'test prompt')
    expect(manifest.requests[0].dispatch.args.output_format).toBe('json')
  })

  it('sets the prompt as the task', () => {
    const manifest = buildDepClassifierManifest('/run/dir', 'my task prompt')
    expect(manifest.requests[0].dispatch.args.task).toBe('my task prompt')
  })

  it('includes a descriptive label', () => {
    const manifest = buildDepClassifierManifest('/run/dir', 'prompt')
    expect(manifest.requests[0].dispatch.args.label).toBe('dep-classifier')
  })
})

describe('buildDepClassifierPrompt — multi-env (envInfo)', () => {
  const ENV_INFO = {
    envs: {
      library: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary' },
        users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } },
      },
      webstation: {
        urls: { default: 'https://lib.com/MicroStrategyLibrary/apps/admin-modeling' },
        users: { admin: { user: 'mstr1', pass_env: 'QA_WEBSTATION_ADMIN_PASS' } },
      },
    },
  }

  it('injects an Environment Pool hint when envInfo.envs is present', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' }, ENV_INFO)
    expect(prompt).toContain('## Environment Pool (for dependency inference)')
    expect(prompt).toContain('`library`')
    expect(prompt).toContain('`webstation`')
  })

  it('omits the Environment Pool section when envInfo.envs is absent', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' }, null)
    expect(prompt).not.toContain('## Environment Pool (for dependency inference)')
  })
})

describe('depClassifierBuilder — creation_profile instruction', () => {
  it('instructs the classifier to set a creation_profile on every strategy object', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toMatch(/creation_profile/i)
    expect(prompt).toMatch(/kebab-case/i)
  })

  it('includes creation_profile in the schema example', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toMatch(/"creation_profile":\s*"[a-z0-9-]+"/)
  })

  it('tells the classifier to reuse the same profile for objects that share context', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toMatch(/reuse the same/i)
  })

  it('uses the string "default" as the fallback name', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'X-1', '/run', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toMatch(/"default"/)
  })
})

describe('buildDepClassifierPrompt — inventory seed block (strategy-object-inventory)', () => {
  const MATCHES = [{ name: 'QA-Existing', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', object_id: 'G1' }]

  it('appends the "## Existing Objects (inventory)" block in fresh mode when inventoryMatches are given', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'BCED-4819', '/run',
      { strategyTestRunDir: '/runs/strategy/x', inventoryMatches: MATCHES })
    expect(prompt).toContain('## Existing Objects (inventory)')
    expect(prompt).toContain('reused_from_inventory')
    expect(prompt).toContain('"name": "QA-Existing"')
  })

  it('appends the inventory block in audit mode (seed present) too', () => {
    const seed = { strategy_objects: [{ name: 'Seeded', object_type: 'report', source: 'seed' }], standalone_files: [], typed_index: {}, seed_metadata: {} }
    const prompt = buildDepClassifierPrompt('qa plan', 'BCED-4819', '/run',
      { strategyTestRunDir: '/runs/strategy/x', inventoryMatches: MATCHES }, null, seed)
    expect(prompt).toContain('audit-and-enrich')
    expect(prompt).toContain('## Existing Objects (inventory)')
    expect(prompt).toContain('"name": "QA-Existing"')
  })

  it('omits the inventory block when there are no matches (default)', () => {
    const prompt = buildDepClassifierPrompt('qa plan', 'BCED-4819', '/run', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).not.toContain('## Existing Objects (inventory)')
  })
})

describe('buildDepClassifierPrompt — Stage-2 covers_iterates + iteration_fixture_bindings (Task 2)', () => {
  it('from-scratch prompt schema example includes covers_iterates on strategy objects', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('covers_iterates')
  })

  it('from-scratch prompt schema example includes a top-level iteration_fixture_bindings array', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('iteration_fixture_bindings')
  })

  it('from-scratch prompt names the exact binding tuple fields', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('source_scenario_id')
    expect(prompt).toContain('"dimension"')
    expect(prompt).toContain('fixture_name')
  })

  it('from-scratch prompt states the one-binding-per-exact-member Rule', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    // The surface-blind binding is the fallback every surface resolves through, so the rule
    // insists on it explicitly: a member left with only surface-scoped bindings leaves its
    // other surfaces unbound, which fixtureCoverage now reports as `missing`.
    expect(prompt).toMatch(/Iterates:.*member.*MUST appear in exactly one surface-blind binding/is)
    expect(prompt).toMatch(/ALWAYS emit that one/i)
    expect(prompt).not.toMatch(/do not invent a fixture or defer a value to a human/i)
    expect(prompt).toMatch(/bind a route only when authorability is verified/i)
    expect(prompt).toMatch(/feasibility.*unverified/i)
    expect(prompt).toMatch(/remediation/i)
  })

  it('audit prompt schema/task text includes covers_iterates and iteration_fixture_bindings', () => {
    const seed = { strategy_objects: [{ name: 'Seeded', object_type: 'report', source: 'seed' }], standalone_files: [], typed_index: {}, seed_metadata: {} }
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' }, null, seed)
    expect(prompt).toContain('covers_iterates')
    expect(prompt).toContain('iteration_fixture_bindings')
  })

  it('audit prompt states the same one-binding-per-exact-member Rule', () => {
    const seed = { strategy_objects: [{ name: 'Seeded', object_type: 'report', source: 'seed' }], standalone_files: [], typed_index: {}, seed_metadata: {} }
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' }, null, seed)
    // The surface-blind binding is the fallback every surface resolves through, so the rule
    // insists on it explicitly: a member left with only surface-scoped bindings leaves its
    // other surfaces unbound, which fixtureCoverage now reports as `missing`.
    expect(prompt).toMatch(/Iterates:.*member.*MUST appear in exactly one surface-blind binding/is)
    expect(prompt).toMatch(/ALWAYS emit that one/i)
    expect(prompt).not.toMatch(/do not invent a fixture or defer a value to a human/i)
    expect(prompt).toMatch(/bind a route only when authorability is verified/i)
    expect(prompt).toMatch(/feasibility.*unverified/i)
    expect(prompt).toMatch(/remediation/i)
  })
})

// Fix A3 part 2 (Task 7): from-scratch prompt teaches the optional
// acceptance_fixture_bindings collection (zero-iteration scenarios).
describe('buildDepClassifierPrompt — acceptance_fixture_bindings (Task 7)', () => {
  it('from-scratch prompt schema example includes a top-level acceptance_fixture_bindings array', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toContain('acceptance_fixture_bindings')
  })

  it('from-scratch prompt names the exact acceptance binding fields', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toMatch(/acceptance_fixture_bindings[\s\S]*source_scenario_id/)
    expect(prompt).toMatch(/acceptance_fixture_bindings[\s\S]*fixture_name/)
  })

  it('states the rule is OPTIONAL for zero-iteration scenarios', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toMatch(/OPTIONAL/)
    expect(prompt).toMatch(/no.*Iterates.*declaration/is)
  })

  it('forbids binding a scenario that declares Iterates', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    expect(prompt).toMatch(/NEVER.*Iterates/is)
  })
})

describe('buildDepClassifierPrompt — exclusive-clone binding rule (S2.1)', () => {
  it('classifier prompt tells the classifier to bind by base alias and never mint __x aliases', () => {
    const sentence = 'Bind by base alias only; never emit per-scenario copies or aliases containing `__x` — Stage 2.7 mints exclusive clones for mutating scenarios automatically.'
    const fromScratch = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' })
    const seed = { strategy_objects: [{ name: 'Seeded', object_type: 'report', source: 'seed' }], standalone_files: [], typed_index: {}, seed_metadata: {} }
    const audit = buildDepClassifierPrompt(QA_PLAN_TEXT, 'BCED-4945', '/run/dir', { strategyTestRunDir: '/runs/strategy/x' }, null, seed)
    expect(fromScratch).toContain(sentence)
    expect(audit).toContain(sentence)
  })
})
