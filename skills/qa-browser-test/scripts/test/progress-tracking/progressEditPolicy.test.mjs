import { describe, it, expect } from 'vitest'
import { validateProgressEdit } from '../../lib/progress-tracking/progressEditPolicy.mjs'
import { renderUnitScaffold } from '../../lib/test-plan/progressScaffold.mjs'

// A well-formed, freshly-rendered v2 unit fragment (shape mirrors
// test-plan/progressScaffold.mjs's renderUnitScaffold output) — the fixture
// most tests below mutate one field of at a time. Hand-authored (rather than
// rendered) ONLY so the `replace()` substring-mutation helper below has fixed,
// readable anchors to target for the negative/corruption cases — see
// RENDERED_SHARD below for the real-renderer-derived counterpart, and the
// "fixture fidelity guard" test that keeps the two from silently diverging.
const FRESH_UNIT = `<!-- unit: scenario-04--Library-Report--authoring -->
### scenario-04--Library-Report--authoring — Metric data type formatting (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** QA-MetricType-Report
**Depends on:** (none)

**Setup:**
1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>

**Checks:**
- [ ] \`chk-1\` metric-data-type = Date (fixture: QA-MetricType-Report)
- [ ] \`chk-2\` metric-data-type = String (fixture: QA-MetricType-Report)
`

const OTHER_UNIT = `<!-- unit: scenario-04--Library-Report--consumption -->
### scenario-04--Library-Report--consumption — Metric data type formatting (Library-Report/consumption)
**Status:** ⏳ Pending
**Coverage depth:** secondary
**Fixture:** QA-MetricType-Report
**Depends on:** scenario-04--Library-Report--authoring (requires_artifact)

**Setup:**
1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>

**Checks:**
- [ ] \`chk-3\` metric-data-type = Date (fixture: QA-MetricType-Report)
`

const SHARD = `${FRESH_UNIT}\n${OTHER_UNIT}`
const UNIT_ID = 'scenario-04--Library-Report--authoring'
const OTHER_ID = 'scenario-04--Library-Report--consumption'

// Small text-level mutation helpers scoped to FRESH_UNIT/OTHER_UNIT — every
// test edits exactly one field so the resulting violation set is unambiguous.
function replace(text, before, after) {
  if (!text.includes(before)) throw new Error(`fixture drift: "${before}" not found`)
  return text.replace(before, after)
}

// A minimal manifest (Task 3 shape), sized to reproduce FRESH_UNIT/OTHER_UNIT
// above via the REAL renderUnitScaffold — not hand-copied. This is what keeps
// this suite honest against renderUnitScaffold format drift (the exact
// generator/consumer-drift failure progressEditPolicy.mjs's own module comment
// warns about): if the renderer's shape ever changes, RENDERED_FRESH_UNIT stops
// matching FRESH_UNIT and the "fixture fidelity guard" test below fails loudly,
// instead of this suite silently validating against a stale hand-copy forever.
const MANIFEST = {
  source_scenarios: [{ id: 'scenario-04', title: 'Metric data type formatting', priority: 'P1' }],
  execution_units: [
    { id: UNIT_ID, source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    { id: OTHER_ID, source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
  ],
  checks: [
    { check_id: 'chk-1', unit_id: UNIT_ID, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    { check_id: 'chk-2', unit_id: UNIT_ID, dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
    { check_id: 'chk-3', unit_id: OTHER_ID, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
  ],
  dependencies: [{ from: UNIT_ID, to: OTHER_ID, type: 'requires_artifact' }],
}
const AUTHORING_UNIT = MANIFEST.execution_units[0]
const CONSUMPTION_UNIT = MANIFEST.execution_units[1]

const RENDERED_FRESH_UNIT = renderUnitScaffold(AUTHORING_UNIT, MANIFEST)
const RENDERED_OTHER_UNIT = renderUnitScaffold(CONSUMPTION_UNIT, MANIFEST)
const RENDERED_SHARD = `${RENDERED_FRESH_UNIT}\n${RENDERED_OTHER_UNIT}`

describe('validateProgressEdit — fixture fidelity guard', () => {
  it('the hand-authored FRESH_UNIT/OTHER_UNIT literals match renderUnitScaffold\'s real output byte-for-byte', () => {
    // If this fails, renderUnitScaffold's format changed and the hand-authored
    // literals above (and every `replace()`-based mutation anchored to them)
    // are stale — update them to match before trusting any other test here.
    expect(RENDERED_FRESH_UNIT).toBe(FRESH_UNIT)
    expect(RENDERED_OTHER_UNIT).toBe(OTHER_UNIT)
  })
})

describe('validateProgressEdit — actor identity', () => {
  it('accepts exactly planner, runtime, migration', () => {
    for (const actor of ['planner', 'runtime', 'migration']) {
      const result = validateProgressEdit({ before: SHARD, after: SHARD, actor, allowedUnitIds: [UNIT_ID] })
      expect(result.ok).toBe(true)
    }
  })

  it('rejects any other actor name', () => {
    const result = validateProgressEdit({ before: SHARD, after: SHARD, actor: 'admin', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unknown_actor')).toBe(true)
  })
})

describe('validateProgressEdit — planner authority (Setup text + allowed Notes only)', () => {
  it('allows the planner to rewrite Setup text (before derived from the real renderer)', () => {
    const after = RENDERED_SHARD.replace(
      '1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>',
      '1. [ ] Open the Library-Report and confirm the metric column renders a Date value',
    )
    const result = validateProgressEdit({ before: RENDERED_SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
  })

  it('allows the planner to add a Notes section', () => {
    const after = replace(SHARD, '- [ ] `chk-2` metric-data-type = String (fixture: QA-MetricType-Report)\n',
      '- [ ] `chk-2` metric-data-type = String (fixture: QA-MetricType-Report)\n\n**Notes:**\nBlocked on env provisioning.\n')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
  })

  it('rejects the planner altering Status', () => {
    const after = replace(SHARD, '**Status:** ⏳ Pending\n**Coverage depth:** master', '**Status:** ✅ Pass\n**Coverage depth:** master')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unauthorized_status_change')).toBe(true)
  })

  it('rejects the planner flipping a checkbox glyph', () => {
    const after = replace(SHARD, '- [ ] `chk-1`', '- [x] `chk-1`')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unauthorized_checkbox_change')).toBe(true)
  })
})

describe('validateProgressEdit — runtime authority (status + checkbox glyphs only)', () => {
  it('allows runtime to alter Status (before derived from the real renderer)', () => {
    const after = replace(RENDERED_SHARD, '**Status:** ⏳ Pending\n**Coverage depth:** master', '**Status:** ✅ Pass\n**Coverage depth:** master')
    const result = validateProgressEdit({ before: RENDERED_SHARD, after, actor: 'runtime', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
  })

  it('allows runtime to flip checkbox glyphs without touching check text', () => {
    const after = replace(SHARD, '- [ ] `chk-1` metric-data-type = Date', '- [x] `chk-1` metric-data-type = Date')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'runtime', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
  })

  it('rejects runtime rewriting Setup text', () => {
    const after = SHARD.replace(
      '1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>',
      '1. [ ] Executor improvised a step',
    )
    const result = validateProgressEdit({ before: SHARD, after, actor: 'runtime', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unauthorized_setup_change')).toBe(true)
  })

  it('rejects runtime adding Notes', () => {
    const after = replace(SHARD, '- [ ] `chk-2` metric-data-type = String (fixture: QA-MetricType-Report)\n',
      '- [ ] `chk-2` metric-data-type = String (fixture: QA-MetricType-Report)\n\n**Notes:**\nExecutor note.\n')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'runtime', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unauthorized_notes_change')).toBe(true)
  })
})

describe('validateProgressEdit — Setup checkbox glyph ownership (Task 17 obligation 2)', () => {
  it('allows runtime to flip a Setup step glyph without touching Setup text', () => {
    const after = replace(SHARD,
      '1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>',
      '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'runtime', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
  })

  it('rejects planner flipping a Setup step glyph — glyphs are exclusively runtime\'s per the ownership table', () => {
    const after = replace(SHARD,
      '1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>',
      '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unauthorized_setup_glyph_change')).toBe(true)
  })

  // Post-review round: a COMBINED text+glyph edit is where the actor split above
  // is not the whole story — a planner rewriting Setup text must never be able to
  // silently revert a runtime tick as a side effect of that same edit.
  const TICKED_SHARD = replace(SHARD,
    '1. [ ] <natural language instruction — navigate to the fixture and prepare for checks>',
    '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>')

  it('a runtime-ticked Setup box survives a planner Setup-text rewrite — neither reverted nor rejected (Important 1)', () => {
    const after = replace(TICKED_SHARD,
      '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>',
      '1. [x] Open the Library-Report and confirm the metric column renders a Date value')
    const result = validateProgressEdit({ before: TICKED_SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
    expect(after).toContain('1. [x] Open the Library-Report and confirm the metric column renders a Date value')
  })

  it('rejects a planner Setup-text edit that also reverts a runtime tick back to pending (Important 2)', () => {
    const after = replace(TICKED_SHARD,
      '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>',
      '1. [ ] Open the Library-Report and confirm the metric column renders a Date value')
    const result = validateProgressEdit({ before: TICKED_SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'setup_glyph_reverted')).toBe(true)
  })

  it('allows a planner Setup rewrite that adds a new pending step while preserving an existing tick (legit growth)', () => {
    const after = replace(TICKED_SHARD,
      '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>',
      '1. [x] <natural language instruction — navigate to the fixture and prepare for checks>\n2. [ ] <verify the initial state before running checks>')
    const result = validateProgressEdit({ before: TICKED_SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
  })
})

describe('validateProgressEdit — universal rejections (both planner and runtime)', () => {
  const CASES = [
    {
      label: 'check text changes',
      mutate: (t) => replace(t, 'metric-data-type = Date (fixture: QA-MetricType-Report)', 'metric-data-type = Timestamp (fixture: QA-MetricType-Report)'),
      kind: 'check_text_changed',
    },
    {
      label: 'fixture changes',
      mutate: (t) => replace(t, '**Fixture:** QA-MetricType-Report\n**Depends on:** (none)', '**Fixture:** QA-OtherFixture\n**Depends on:** (none)'),
      kind: 'fixture_changed',
    },
    {
      label: 'dependency changes',
      mutate: (t) => replace(t, '**Depends on:** (none)', '**Depends on:** some-other-unit (requires_artifact)'),
      kind: 'dependency_changed',
    },
    {
      label: 'title changes',
      mutate: (t) => replace(t, '### scenario-04--Library-Report--authoring — Metric data type formatting (Library-Report/authoring)',
        '### scenario-04--Library-Report--authoring — Renamed title (Library-Report/authoring)'),
      kind: 'title_changed',
    },
  ]

  for (const actor of ['planner', 'runtime']) {
    for (const { label, mutate, kind } of CASES) {
      it(`${actor} rejects ${label}`, () => {
        const after = mutate(SHARD)
        const result = validateProgressEdit({ before: SHARD, after, actor, allowedUnitIds: [UNIT_ID] })
        expect(result.ok).toBe(false)
        expect(result.violations.some((v) => v.kind === kind)).toBe(true)
      })
    }
  }

  it('rejects unit order changes', () => {
    const after = `${OTHER_UNIT}\n${FRESH_UNIT}`
    const result = validateProgressEdit({ before: SHARD, after, actor: 'planner', allowedUnitIds: [UNIT_ID, OTHER_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unit_order_changed')).toBe(true)
  })

  it('rejects a change to a unit outside allowedUnitIds', () => {
    const after = replace(SHARD, '**Status:** ⏳ Pending\n**Coverage depth:** secondary', '**Status:** ✅ Pass\n**Coverage depth:** secondary')
    // Only UNIT_ID (the authoring unit) is authorized; the mutation lands on OTHER_ID (consumption).
    const result = validateProgressEdit({ before: SHARD, after, actor: 'runtime', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unauthorized_unit_change' && v.detail.unit_id === OTHER_ID)).toBe(true)
  })
})

describe('validateProgressEdit — migration actor', () => {
  it('accepts preserved legacy field values that differ from freshly-rendered defaults, after structural validation', () => {
    // Simulate migrating a real, already-executed unit (Pass status, ticked
    // checkbox, populated Notes) into the strict fragment grammar — every
    // field below differs from FRESH_UNIT's defaults, which planner/runtime
    // would each reject individually, but migration is exempt from the
    // per-field ownership diff (plan-shared-context.md: "migration... require[s]
    // explicit migration" for legacy-value-carrying transforms).
    const after = SHARD
      .replace('**Status:** ⏳ Pending\n**Coverage depth:** master', '**Status:** ✅ Pass\n**Coverage depth:** master')
      .replace('- [ ] `chk-1`', '- [x] `chk-1`')
      .replace('- [ ] `chk-2` metric-data-type = String (fixture: QA-MetricType-Report)\n',
        '- [ ] `chk-2` metric-data-type = String (fixture: QA-MetricType-Report)\n\n**Notes:**\nMigrated from legacy run.\n')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'migration', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(true)
  })

  it('still validates fragment structure — a malformed unit block throws the Task 10 grammar error, not a swallowed violation', () => {
    const malformed = SHARD.replace('### scenario-04--Library-Report--authoring —', '### scenario-04--WRONG-ID —')
    expect(() => validateProgressEdit({ before: SHARD, after: malformed, actor: 'migration', allowedUnitIds: [UNIT_ID] }))
      .toThrow(/PROGRESS_FRAGMENT_HEADER_MISMATCH|does not match/)
  })

  it('still rejects unit order changes (order is structural, not a field value)', () => {
    const after = `${OTHER_UNIT}\n${FRESH_UNIT}`
    const result = validateProgressEdit({ before: SHARD, after, actor: 'migration', allowedUnitIds: [UNIT_ID, OTHER_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unit_order_changed')).toBe(true)
  })

  it('still rejects a change to a unit outside allowedUnitIds', () => {
    const after = replace(SHARD, '**Status:** ⏳ Pending\n**Coverage depth:** secondary', '**Status:** ✅ Pass\n**Coverage depth:** secondary')
    const result = validateProgressEdit({ before: SHARD, after, actor: 'migration', allowedUnitIds: [UNIT_ID] })
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'unauthorized_unit_change')).toBe(true)
  })
})

describe('validateProgressEdit — no-op edits', () => {
  it('is ok for every actor when before and after are identical (before derived from the real renderer)', () => {
    for (const actor of ['planner', 'runtime', 'migration']) {
      const result = validateProgressEdit({ before: RENDERED_SHARD, after: RENDERED_SHARD, actor, allowedUnitIds: [] })
      expect(result.ok).toBe(true)
      expect(result.violations).toEqual([])
    }
  })
})
