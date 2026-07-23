import { describe, it, expect } from 'vitest'
import { buildDepClassifierPrompt } from '../lib/object-provisioning/depClassifierBuilder.mjs'
import { classifierStagingOutputPath } from '../lib/object-provisioning/classifierPromotion.mjs'

const QA_PLAN = `# X-1 QA Plan
## scenario-01 — open dashboard (P1)
1. Open DSH_A and verify
`

const SEED = {
  strategy_objects: [
    { name: 'DSH_A', object_type: 'dashboard', creation_steps: 'create A', source: 'seed' },
    { name: 'PV_X', object_type: 'personal_view', source: 'seed',
      typed_payload: { owner: 'mstr1', source_dashboard: 'DSH_A' } },
  ],
  standalone_files: [],
  typed_index: { dashboard: ['DSH_A'], personal_view: ['PV_X'], document: [], user: [] },
  seed_metadata: { creation_invariants: { object_ids: 'not pinned' } },
  warnings: [],
}

describe('buildDepClassifierPrompt — audit-and-enrich mode', () => {
  it('falls back to the from-scratch task when seed is null', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' })
    expect(prompt).not.toContain('## Seed')
    expect(prompt).toContain('Analyze the QA plan above and produce a JSON file')
  })

  it('switches to audit-and-enrich mode when a seed is supplied', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toContain('## Seed')
    expect(prompt).toContain('audit-and-enrich')
    expect(prompt).toContain('Never drop a seed entry')
  })

  it('inlines the seed JSON verbatim under ## Seed', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toContain('"DSH_A"')
    expect(prompt).toContain('"PV_X"')
    expect(prompt).toContain('"creation_invariants"')
  })

  it('instructs the agent to enrich missing planner fields', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toMatch(/scenarios\[\]/)
    expect(prompt).toMatch(/target_location/)
    expect(prompt).toMatch(/creation_profile/)
    expect(prompt).toMatch(/when_to_use/)
  })

  it('instructs the agent to append audit_inferred entries for plan-required objects not in seed', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toContain('"audit_inferred"')
    expect(prompt).toMatch(/required by the QA plan but absent from the seed/i)
  })

  it('forbids removing/renaming/merging seed entries', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toMatch(/forbid|do not|never/i)
    expect(prompt).toMatch(/remove|rename|merge/i)
  })

  it('preserves seed_metadata in the output contract', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toContain('seed_metadata')
  })

  it('mentions defaults for target_location based on object_type', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toMatch(/\/Shared Reports\/X-1\//)
    expect(prompt).toMatch(/\/Personal\//)
  })

  // Task 8 (run-dir-sharding, Increment 2 activation): the classifier — in
  // BOTH from-scratch and audit-and-enrich mode — must be told to write to
  // the staged path, never the legacy root objects_to_create.json.
  it('directs the agent to write to the staging path, never the legacy root path', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toContain(classifierStagingOutputPath('/run'))
    expect(prompt).not.toContain('/run/objects_to_create.json')
  })
})

// Fix A3 part 2 (Task 7): teach the classifier the optional acceptance_fixture_bindings
// output collection in audit-and-enrich mode too, not just from-scratch mode.
describe('buildDepClassifierPrompt — acceptance_fixture_bindings (Task 7, audit mode)', () => {
  it('mentions the acceptance_fixture_bindings collection in the audit task instructions', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toContain('acceptance_fixture_bindings')
  })

  it('names the exact binding fields (source_scenario_id, fixture_name)', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toMatch(/acceptance_fixture_bindings[\s\S]*source_scenario_id/)
    expect(prompt).toMatch(/acceptance_fixture_bindings[\s\S]*fixture_name/)
  })

  it('states the binding is OPTIONAL, unlike the required iteration_fixture_bindings rule', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toMatch(/OPTIONAL/)
  })

  it('states an acceptance binding must never target a scenario that declares Iterates', () => {
    const prompt = buildDepClassifierPrompt(QA_PLAN, 'X-1', '/run', { strategyTestRunDir: '/runs/x' }, null, SEED)
    expect(prompt).toMatch(/NEVER.*Iterates/is)
  })
})
