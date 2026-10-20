// Task 13 (Increment 3) Step 1 — failing context-closure tests for
// buildShardContext. Asserts inclusion of the shard's own units/checks,
// referenced source scenarios, dependency edges touching the shard, compact
// cross-shard endpoint stubs, referenced fixtures/objects/bindings, and
// environment data — and asserts unrelated ids / full aggregates are absent.
// Also asserts the rendered prompt never exceeds the hard 64 KiB
// planner-prompt ceiling (plan-shared-context.md Global Constraints).

import { describe, it, expect } from 'vitest'
import { buildShardContext, SHARD_PROMPT_TOO_LARGE, HARD_SHARD_PROMPT_CEILING_BYTES } from '../../lib/test-plan/shardContext.mjs'

// Interleaved multi-family manifest (same shape/ids as progressStore.test.mjs's
// fixture) — three families (Library/BIWeb/Webstation), a cross-family
// dependency edge (U_LIB_1 -> U_LIB_2, same family — NOT cross-shard) and a
// second edge that genuinely crosses shard families (U_LIB_1 -> U_BIWEB).
const U_LIB_1 = 'scenario-001--Library-Dashboard--view'
const U_BIWEB = 'scenario-001--BIWeb-Document--view'
const U_LIB_2 = 'scenario-002--Library-Dashboard--edit'
const U_WS = 'scenario-002--Webstation-Editor--view'
const U_LIB_3 = 'scenario-003--Library-Dashboard--view'

function manifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [
      { id: 'scenario-001', title: 'Login flow', priority: 'P1' },
      { id: 'scenario-002', title: 'Grid sort', priority: 'P2' },
      { id: 'scenario-003', title: 'Export to Excel', priority: 'P2' },
    ],
    execution_units: [
      { id: U_LIB_1, source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: U_BIWEB, source_scenario_id: 'scenario-001', surface: 'BIWeb-Document', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: U_LIB_2, source_scenario_id: 'scenario-002', surface: 'Library-Dashboard', mode: 'edit', kind: 'browser', coverage_depth: 'master' },
      { id: U_WS, source_scenario_id: 'scenario-002', surface: 'Webstation-Editor', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: U_LIB_3, source_scenario_id: 'scenario-003', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'chk-001a', unit_id: U_LIB_1, dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
      { check_id: 'chk-002a', unit_id: U_BIWEB, dimension: 'title', value: 'Login flow', fixture_name: 'QA-Doc' },
      { check_id: 'chk-003a', unit_id: U_LIB_2, dimension: 'edit', value: 'saves', fixture_name: 'QA-Dash' },
      { check_id: 'chk-004a', unit_id: U_WS, dimension: 'editor', value: 'opens', fixture_name: 'QA-Dash' },
      { check_id: 'chk-005a', unit_id: U_LIB_3, dimension: 'export', value: 'xlsx', fixture_name: 'QA-Dash' },
    ],
    dependencies: [
      { from: U_LIB_1, to: U_LIB_2, type: 'fixture' },
      { from: U_LIB_1, to: U_BIWEB, type: 'requires_artifact' },
    ],
  }
}

const PARSED_PLAN = {
  title: 'Sample Plan',
  commonSetup: [],
  scenarios: [
    { id: 'scenario-001', title: 'Login flow', category: 'Auth', subcategory: 'Login', priority: 'P1', steps: [{ action: 'Sign in', expected: 'Dashboard loads' }] },
    { id: 'scenario-002', title: 'Grid sort', category: 'Grid', subcategory: 'Sort', priority: 'P2', steps: [{ action: 'Sort by column', expected: 'Rows re-order' }] },
    { id: 'scenario-003', title: 'Export to Excel', category: 'Export', subcategory: 'Excel', priority: 'P2', steps: [{ action: 'Click Export', expected: 'File downloads' }] },
    { id: 'scenario-999', title: 'Unrelated scenario', category: 'X', subcategory: 'Y', priority: 'P3', steps: [{ action: 'Do something unrelated', expected: 'Nothing shard-relevant' }] },
  ],
}

const OBJECTS = {
  standalone_files: [{ name: 'unrelated_file.csv', target_path: 'test-data/unrelated_file.csv', when_to_use: 'never referenced by this shard' }],
  strategy_objects: [
    { name: 'QA-Dash', object_type: 'dashboard', when_to_use: 'referenced by this shard' },
    { name: 'QA-Doc', object_type: 'document', when_to_use: 'referenced by this shard' },
    { name: 'QA-Unrelated', object_type: 'dashboard', when_to_use: 'never referenced by this shard' },
  ],
  iteration_fixture_bindings: [
    { source_scenario_id: 'scenario-001', dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
    { source_scenario_id: 'scenario-999', dimension: 'x', value: 'y', fixture_name: 'QA-Unrelated' },
  ],
}

const ENV_INFO = {
  project: 'BCIN-8194',
  envs: {
    library: { urls: { default: 'https://env/MicroStrategyLibrary' }, users: { admin: 'ai-admin-1' } },
    webstation: { urls: {}, users: {} },
    bi_web: { urls: {}, users: {} },
  },
}

// The library-01 shard as progressLayout.mjs's partitionProgressUnits would
// produce it (family "Library", units in global order).
const LIBRARY_SHARD = { id: 'library-01', family: 'Library', unit_ids: [U_LIB_1, U_LIB_2, U_LIB_3] }

function context(overrides = {}) {
  return buildShardContext({
    shard: LIBRARY_SHARD, manifest: manifest(), parsedPlan: PARSED_PLAN, objects: OBJECTS, envInfo: ENV_INFO, ...overrides,
  })
}

describe('buildShardContext — inclusion', () => {
  it('includes this shard\'s own units and their checks (rendered via the same scaffold shape shards store)', () => {
    const prompt = context()
    expect(prompt).toContain(`<!-- unit: ${U_LIB_1} -->`)
    expect(prompt).toContain(`<!-- unit: ${U_LIB_2} -->`)
    expect(prompt).toContain(`<!-- unit: ${U_LIB_3} -->`)
    expect(prompt).toContain('`chk-001a`')
    expect(prompt).toContain('`chk-003a`')
    expect(prompt).toContain('`chk-005a`')
  })

  it('includes the referenced source scenarios (title + steps) for this shard\'s units', () => {
    const prompt = context()
    expect(prompt).toContain('scenario-001: Login flow')
    expect(prompt).toContain('Sign in')
    expect(prompt).toContain('scenario-002: Grid sort')
    expect(prompt).toContain('Sort by column')
    expect(prompt).toContain('scenario-003: Export to Excel')
    expect(prompt).toContain('Click Export')
  })

  it('includes dependency edges touching the shard', () => {
    const prompt = context()
    expect(prompt).toContain(`\`${U_LIB_1}\` --(fixture)--> \`${U_LIB_2}\``)
    expect(prompt).toContain(`\`${U_LIB_1}\` --(requires_artifact)--> \`${U_BIWEB}\``)
  })

  it('includes a compact cross-shard endpoint stub for the foreign unit on a crossing edge, without its checks', () => {
    const prompt = context()
    // U_BIWEB is the foreign endpoint of the second edge — present as a stub...
    expect(prompt).toContain(`\`${U_BIWEB}\` (BIWeb-Document/view, secondary)`)
    // ...but its own check_id must never leak into the prompt anywhere.
    expect(prompt).not.toContain('chk-002a')
    // U_LIB_2 is IN this shard (not foreign) — must not appear in the stub section.
    const stubSection = prompt.split('## Cross-Shard Endpoints')[1].split('## Referenced Fixtures')[0]
    expect(stubSection).not.toContain(U_LIB_2)
  })

  it('includes referenced fixtures/object entries', () => {
    const prompt = context()
    expect(prompt).toContain('QA-Dash')
  })

  it('includes referenced fixture bindings for this shard\'s scenarios', () => {
    const prompt = context()
    expect(prompt).toContain('scenario-001: rows = 86 → QA-Dash')
  })

  it('renders supplied frozen descriptions in the human checklist and retains structured bindings', () => {
    const checks = manifest().checks.filter((check) => LIBRARY_SHARD.unit_ids.includes(check.unit_id))
    const entries = checks.map((check, index) => ({
      unit_id: check.unit_id,
      check_id: check.check_id,
      text: `Frozen description ${index + 1}`,
      source_refs: [{ scenario_id: 'scenario-001', step_index: 0 }],
    }))
    const prompt = context({ checkpointPresentation: { format: 'prose-v1', entries } })
    const yourUnits = prompt.split('## Your Units (shard "library-01")\n\n')[1]
      .split('\n\n## Frozen Checkpoint Descriptions')[0]
    const humanRows = yourUnits.split('**Checks:**\n').slice(1)
      .flatMap((section) => section.split('\n').filter((line) => line.startsWith('- [')))

    expect(humanRows).toEqual(entries.map((entry) => `- [ ] ${entry.text}`))
    expect(humanRows.every((line) => checks.every((check) => !line.includes(check.check_id)))).toBe(true)
    expect(prompt).toContain('## Frozen Checkpoint Descriptions (immutable)')
    expect(prompt).toContain('"check_id":"chk-001a"')
    expect(Buffer.byteLength(prompt, 'utf8')).toBeLessThanOrEqual(HARD_SHARD_PROMPT_CEILING_BYTES)
  })

  it('keeps the legacy hash checklist when no presentation is supplied', () => {
    expect(context()).toContain('- [ ] `chk-001a` rows = 86 (fixture: QA-Dash)')
    expect(context()).not.toContain('## Frozen Checkpoint Descriptions (immutable)')
  })

  it('includes environment data', () => {
    const prompt = context()
    expect(prompt).toContain('library')
    expect(prompt).toContain('default')
  })

  // Phase 4b (B3 / item 9): the shard prompt's own rule 2 ("never add a new
  // heading of your own") is why qa-test-planner never emitted a ## Usage
  // block — the required instruction must show up here as an explicit
  // exception, not be left implicit, or the agent has no basis to distinguish
  // "don't invent shard content headings" from "do append this one".
  it('requires the ## Usage reporting block, carved out as the one exception to "never add a new heading"', () => {
    const prompt = context()
    expect(prompt).toMatch(/## Usage reporting \(REQUIRED\)/)
    expect(prompt).toMatch(/exception/i)
    expect(prompt).toContain('- input_tokens:')
  })
})

describe('buildShardContext — exclusion', () => {
  it('excludes an unrelated scenario never referenced by this shard\'s units', () => {
    const prompt = context()
    expect(prompt).not.toContain('Unrelated scenario')
    expect(prompt).not.toContain('scenario-999')
  })

  it('excludes an object/fixture never referenced by this shard\'s checks', () => {
    const prompt = context()
    expect(prompt).not.toContain('QA-Unrelated')
    expect(prompt).not.toContain('unrelated_file.csv')
  })

  it('excludes another shard\'s OWN unit content (webstation unit rendered nowhere but as a foreign id in a dependency context)', () => {
    // U_WS has no dependency edge to/from this shard at all — it must be
    // completely absent, not even as a cross-shard stub.
    const prompt = context()
    expect(prompt).not.toContain(U_WS)
  })

  it('excludes a fixture only referenced by a FOREIGN unit\'s checks (QA-Doc belongs to the cross-shard BIWeb unit, not this shard)', () => {
    const prompt = context()
    // QA-Doc is chk-002a's fixture, and chk-002a belongs to U_BIWEB — a
    // foreign (cross-shard) unit, present here only as a compact stub with no
    // checks. This shard's OWN fixture (QA-Dash) is the only one that should
    // surface in the Referenced Fixtures / Objects section.
    expect(prompt).not.toContain('QA-Doc')
    expect(prompt.match(/QA-Dash/g)?.length).toBeGreaterThan(0)
  })
})

describe('buildShardContext — size bound', () => {
  it('stays at or below the hard 64 KiB planner-prompt ceiling for a realistic shard', () => {
    const prompt = context()
    expect(Buffer.byteLength(prompt, 'utf8')).toBeLessThanOrEqual(HARD_SHARD_PROMPT_CEILING_BYTES)
  })

  it('throws SHARD_PROMPT_TOO_LARGE rather than silently truncating when a shard\'s context would exceed the ceiling', () => {
    const hugeSteps = Array.from({ length: 20000 }, (_, i) => ({ action: `step ${i} ${'x'.repeat(50)}`, expected: 'ok' }))
    const hugePlan = {
      ...PARSED_PLAN,
      scenarios: PARSED_PLAN.scenarios.map((s) => (s.id === 'scenario-001' ? { ...s, steps: hugeSteps } : s)),
    }
    expect(() => context({ parsedPlan: hugePlan })).toThrow(/SHARD_PROMPT_TOO_LARGE/)
    try {
      context({ parsedPlan: hugePlan })
      expect.unreachable()
    } catch (err) {
      expect(err.code).toBe(SHARD_PROMPT_TOO_LARGE)
    }
  })

  it('counts frozen source prose bytes against the hard prompt ceiling', () => {
    const check = manifest().checks[0]
    const checkpointPresentation = { format: 'prose-v1', entries: [{
      unit_id: check.unit_id, check_id: check.check_id, text: 'x'.repeat(HARD_SHARD_PROMPT_CEILING_BYTES),
      source_refs: [{ scenario_id: 'scenario-001', step_index: 0 }],
    }] }
    expect(() => context({ shard: { ...LIBRARY_SHARD, unit_ids: [check.unit_id] }, checkpointPresentation }))
      .toThrow(/SHARD_PROMPT_TOO_LARGE/)
  })
})

describe('buildShardContext — narrowed unit_ids (rewrite-mode scoping)', () => {
  it('renders only the passed unit_ids, even when they are a subset of the shard\'s full membership', () => {
    const prompt = context({ shard: { id: 'library-01', family: 'Library', unit_ids: [U_LIB_1] } })
    expect(prompt).toContain(`<!-- unit: ${U_LIB_1} -->`)
    expect(prompt).not.toContain(`<!-- unit: ${U_LIB_2} -->`)
    expect(prompt).not.toContain(`<!-- unit: ${U_LIB_3} -->`)
    // Its referenced scenario narrows too.
    expect(prompt).toContain('scenario-001: Login flow')
    expect(prompt).not.toContain('scenario-002: Grid sort')
  })
})
