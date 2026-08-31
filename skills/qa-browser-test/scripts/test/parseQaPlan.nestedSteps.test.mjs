import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/test-plan/parseQaPlan.mjs'

// Regression for the parseSteps nesting-depth undercount (flagged as a non-blocking
// observation during the qa-plan parity-recall-fix work).
//
// The historical parseSteps hardcoded action-at-level-3 / expected-at-level-4. Real
// qa-plan-orchestrator plans (e.g. output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md)
// put an `Applies to:` matrix line at level 3, which pushes the setup line to level 4,
// its action to level 5, and expected results to level 6 — a Given/When/Then tree one
// level deeper than the fixed assumption. Against the real plan this lifted only 4 of 56
// non-empty scenarios' steps (0 of 51 `From Common Setup CS-` occurrences) into
// scenario.steps[].action; the rest were silently dropped, so the qa-test-planner seed
// prompt (testPlanBuilder → resolveCommonSetupRefs → formatScenarioSummary) saw empty
// step lists and never received the Common Setup references to resolve.

// The canonical deeply-nested shape from the real BCIN-8337 plan:
//   level 0  Category
//   level 1    Subcategory
//   level 2      Scenario title (<P#>)
//   level 3        Applies to: … (matrix — consumed, not a step)
//   level 4          From Common Setup CS-N, then open … (given/setup)
//   level 5            <the actual action> (when)
//   level 6              <expected result> (then)
//   level 6              <expected result> (then)
const NESTED_PLAN = [
  '# Feature QA Plan — BCIN-TEST',
  '',
  '- EndToEnd',
  '    - Column-axis metric Sort Criteria selection — golden journey',
  '        * <P1> [happy-path] [AC1] Sort Criteria selection scopes a column-axis metric sort',
  '            - Applies to: Library-Report/authoring; Library-Report/consumption',
  '                - From Common Setup CS-1, then open RPT_ColMetricsSingleRow in report editing mode and open the Advanced Sort Editor for the column axis',
  '                    - Pick a metric in the metric selector, then apply the sort in ascending order',
  '                        - The grid columns reorder so the values ascend for the chosen metric',
  '                        - A USR_Viewer who later opens the saved report sees the same scoped column order',
].join('\n')

describe('parseQaPlan — deeply-nested step regions (Given/When/Then below a matrix line)', () => {
  it('lifts the level-4 "From Common Setup CS-N" setup line into a step action', () => {
    const { scenarios } = parseQaPlan(NESTED_PLAN)
    expect(scenarios).toHaveLength(1)
    const actions = scenarios[0].steps.map((s) => s.action)
    // The regression: previously this scenario captured ZERO steps, so the CS ref
    // never reached scenario.steps[].action and resolveCommonSetupRefs had nothing
    // to resolve.
    expect(actions.some((a) => a.startsWith('From Common Setup CS-1'))).toBe(true)
  })

  it('captures the level-5 action and folds its level-6 expected results', () => {
    const { scenarios } = parseQaPlan(NESTED_PLAN)
    const steps = scenarios[0].steps
    // The matrix line is parsed out; the three semantic levels below it become steps.
    expect(scenarios[0].matrix).toEqual([
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Library-Report', mode: 'consumption' },
    ])
    const when = steps.find((s) => s.action.startsWith('Pick a metric'))
    expect(when).toBeDefined()
    // Both level-6 expected leaves are preserved (joined), not dropped.
    expect(when.expected).toContain('The grid columns reorder')
    expect(when.expected).toContain('A USR_Viewer who later opens the saved report')
  })

  it('captures every scenario step (no scenario silently loses its whole step list)', () => {
    const { scenarios } = parseQaPlan(NESTED_PLAN)
    // setup(given) + action(when) = 2 action steps; the two expected leaves fold in.
    expect(scenarios[0].steps).toHaveLength(2)
  })

  // Boundary guard: the step region ends at the next structural line (level < 3).
  // A stepless (matrix-only) scenario's step scan starts at the *next* scenario's
  // level-2 title, and must not swallow that sibling's steps into its own list.
  it('does not let a matrix-only scenario swallow the following scenario\'s steps', () => {
    const plan = [
      'Plan',
      '- Category',
      '    - Sub',
      '        - Matrix-only scenario <P1>',
      '            - Applies to: Library-Report/authoring',
      '        - Sibling scenario with real steps <P1>',
      '            - Do the sibling action',
      '                - The sibling result appears',
    ].join('\n')
    const { scenarios } = parseQaPlan(plan)
    expect(scenarios).toHaveLength(2)
    // The matrix-only scenario has zero steps — it must not absorb the sibling.
    expect(scenarios[0].steps).toEqual([])
    // The sibling keeps exactly its own step.
    expect(scenarios[1].steps).toEqual([
      { action: 'Do the sibling action', expected: 'The sibling result appears' },
    ])
  })
})

// Task 2 (upstream fixture capability grammar, B1/B2): `Fixture:` / `Provides
// fixture capabilities:` / `Requires fixture capabilities:` annotation lines
// must be lifted OUT of steps[] exactly like `Iterates:` — never degrading to
// a plain {action, expected} step. Fixture:/Provides: lines live in the
// Pre-Requisites area (plan-level, un-bulleted paragraph text — mirroring how
// that section is authored today as markdown tables, not bullets) and fold
// into the plan-level `fixtures` map; a `Requires fixture capabilities:` line
// under a scenario lifts into that scenario's `requires_capabilities`.
describe('parseQaPlan — capability annotations are metadata, never steps (Task 2)', () => {
  const CAPABILITY_PLAN = [
    'Feature QA Plan — Capability Annotations',
    '',
    '## Pre-Requisites',
    '| fixture | description |',
    '| --- | --- |',
    '| FX_ColumnAxis | Library Report with column-axis metrics |',
    'Fixture: FX_ColumnAxis',
    'Provides fixture capabilities: column-axis; axis-cardinality=2',
    '',
    '- EndToEnd',
    '    - Column-axis sort',
    '        - Sort a metric on the column axis <P1>',
    '            - Requires fixture capabilities: column-axis; axis-cardinality>=2',
    '            - Open the Advanced Sort editor for the column axis',
    '                - The sort dialog lists the metric',
  ].join('\n')

  it('lifts all three annotation forms out of steps[] — none degrade to a plain step', () => {
    const { scenarios } = parseQaPlan(CAPABILITY_PLAN)
    expect(scenarios).toHaveLength(1)
    const actions = scenarios[0].steps.map((s) => s.action)
    expect(actions).toEqual(['Open the Advanced Sort editor for the column axis'])
    expect(actions.some((a) => a.includes('Fixture:'))).toBe(false)
    expect(actions.some((a) => a.includes('Provides fixture capabilities'))).toBe(false)
    expect(actions.some((a) => a.includes('Requires fixture capabilities'))).toBe(false)
  })

  it('builds the plan-level fixtures map from Fixture:/Provides: lines', () => {
    const { fixtures } = parseQaPlan(CAPABILITY_PLAN)
    expect(fixtures).toEqual({
      FX_ColumnAxis: {
        provides: [{ token: 'column-axis' }, { token: 'axis-cardinality', value: 2 }],
      },
    })
  })

  it('populates scenario.requires_capabilities from the Requires fixture capabilities: line', () => {
    const { scenarios } = parseQaPlan(CAPABILITY_PLAN)
    expect(scenarios[0].requires_capabilities).toEqual([
      { token: 'column-axis', op: '=' },
      { token: 'axis-cardinality', op: '>=', value: 2 },
    ])
  })

  it('a Provides line attaches to whichever Fixture: line most recently preceded it', () => {
    const plan = [
      'Plan',
      '## Pre-Requisites',
      'Fixture: FX_A',
      'Provides fixture capabilities: alpha',
      'Fixture: FX_B',
      'Provides fixture capabilities: beta',
      '- Category',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    expect(parseQaPlan(plan).fixtures).toEqual({
      FX_A: { provides: [{ token: 'alpha' }] },
      FX_B: { provides: [{ token: 'beta' }] },
    })
  })

  it('annotation-free plans default fixtures to {} and requires_capabilities to [] (byte-identical to today)', () => {
    const { scenarios, fixtures } = parseQaPlan(NESTED_PLAN)
    expect(fixtures).toEqual({})
    expect(scenarios[0].requires_capabilities).toEqual([])
  })

  it('defaults fixtures to {} for empty input', () => {
    expect(parseQaPlan('').fixtures).toEqual({})
  })
})

// Review finding (Important): parseFixtureCapabilities used to scan the ENTIRE raw
// plan text line-by-line, so ANY line normalizing to "Fixture:"/"Provides fixture
// capabilities:" ANYWHERE — nested deep inside a real step's expected-result text,
// or a category/subcategory bullet that happens to be titled "Fixture: ...— folded
// into the plan-level `fixtures` map under a bogus name. It never corrupted
// steps[] (the step text is unchanged either way), but it pollutes the map that
// feeds B1/B2 deterministic capability gates. Fix: the scan is scoped to the plan
// PREAMBLE only (see parseFixtureCapabilities's header comment for the exact rule).
describe('parseQaPlan — fixture-capability scan is scoped to the plan preamble', () => {
  it('ignores a "Fixture:" line deep-nested under a real step\'s expected-result text', () => {
    const plan = [
      'Feature QA Plan — Nested Fixture Line',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Do the action',
      '                - Fixture: Setup',
    ].join('\n')
    const { scenarios, fixtures } = parseQaPlan(plan)
    // The bogus line must NOT be folded into the plan-level fixtures map...
    expect(fixtures).toEqual({})
    // ...and the step text carrying it is unchanged — still an ordinary expected result.
    expect(scenarios[0].steps).toEqual([
      { action: 'Do the action', expected: 'Fixture: Setup' },
    ])
  })

  // A top-level "- Fixture: Setup" bullet is genuinely ambiguous once bulleted
  // fixture declarations are recognized (see the "bulleted fixture-capability
  // annotations" describe block below): it could be a real fixture declaration
  // authored as a bullet, or an ordinary category that merely reuses that
  // vocabulary in its title. Resolved deterministically by POSITION: inside the
  // preamble (before the first non-annotation bullet) it is a declaration; once
  // real scenario content has started, it is ordinary text. Both positions are
  // pinned below.
  it('ignores a category literally titled "Fixture: Setup" once real scenario content has already started (not a fixture declaration — position after the preamble)', () => {
    const plan = [
      'Feature QA Plan — Category Named Fixture',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
      '- Fixture: Setup',
      '    - Sub2',
      '        - Scenario2 <P1>',
      '            - Step2',
      '                - Result2',
    ].join('\n')
    const { categories, fixtures } = parseQaPlan(plan)
    // Both categories parse normally...
    expect(categories).toEqual(['EndToEnd', 'Fixture: Setup'])
    // ...but the second one — arriving after the preamble has already ended at
    // "- EndToEnd" — must never be mistaken for a fixture declaration.
    expect(fixtures).toEqual({})
  })

  it('still populates the fixtures map from legitimate preamble annotations while ignoring a same-named category bullet and nested bogus lines once real content has started (regression guard)', () => {
    const plan = [
      'Feature QA Plan — Mixed',
      '',
      '## Pre-Requisites',
      'Fixture: FX_Real',
      'Provides fixture capabilities: column-axis',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Do the action',
      '                - Result',
      '- Fixture: Decoy',
      '    - Sub2',
      '        - Scenario2 <P1>',
      '            - Do the action',
      '                - Provides fixture capabilities: should-not-attach',
    ].join('\n')
    const { fixtures } = parseQaPlan(plan)
    expect(fixtures).toEqual({
      FX_Real: { provides: [{ token: 'column-axis' }] },
    })
  })

  // Minor finding: a "Provides fixture capabilities:" line with no preceding
  // "Fixture:" line has no fixture name to attach to. This was already handled
  // correctly (state.current is null, so the line is silently skipped) — this
  // test pins that behavior against regression.
  it('silently drops an orphan "Provides fixture capabilities:" line with no preceding Fixture: (no crash, no bogus entry)', () => {
    const plan = [
      'Feature QA Plan — Orphan Provides',
      '',
      '## Pre-Requisites',
      'Provides fixture capabilities: column-axis',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    expect(() => parseQaPlan(plan)).not.toThrow()
    expect(parseQaPlan(plan).fixtures).toEqual({})
  })
})

// Review finding (Important) — under-scoping regression: the preamble-scoping fix
// above defined PREAMBLE as "everything strictly before the first bulleted line".
// But Task 6 (orchestrator, not yet built) may emit a fixture declaration AS A
// BULLET in Pre-Requisites, e.g.:
//   ## Pre-Requisites
//   - Fixture: FX_A
//       Provides fixture capabilities: alpha
//
//   - EndToEnd
//       ...
// Here "- Fixture: FX_A" IS the first bulleted line, so the old rule (a) excluded
// it from the preamble — silently LOSING FX_A from the fixtures map (a false
// negative worse than the original bug: a real fixture the B1/B2 gates need
// vanishes with no diagnostic), and (b) misparsed it as a bogus `categories`
// entry `"Fixture: FX_A"`. Fix: the preamble boundary is redefined as the first
// bullet that is NOT a capability annotation (`isCapabilityAnnotationLine`) — a
// bulleted Fixture:/Provides:/Requires: line is still preamble metadata, exactly
// like its un-bulleted form.
describe('parseQaPlan — bulleted fixture-capability annotations extend the preamble (Task 6 orchestrator compatibility)', () => {
  it('captures a bulleted "- Fixture: FX_A" + un-bulleted "Provides:" continuation line, and does not pollute categories', () => {
    const plan = [
      'Feature QA Plan — Bulleted Fixture',
      '',
      '## Pre-Requisites',
      '- Fixture: FX_A',
      '    Provides fixture capabilities: alpha',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const { fixtures, categories, scenarios } = parseQaPlan(plan)
    expect(fixtures).toEqual({ FX_A: { provides: [{ token: 'alpha' }] } })
    // The bulleted Fixture: line must NOT show up as a bogus category...
    expect(categories).toEqual(['EndToEnd'])
    // ...and the real scenario tree still parses normally.
    expect(scenarios).toHaveLength(1)
    expect(scenarios[0].steps).toEqual([{ action: 'Step', expected: 'Result' }])
  })

  it('captures a MIX of un-bulleted and bulleted fixture declarations in the same preamble', () => {
    const plan = [
      'Feature QA Plan — Mixed Bulleting',
      '',
      '## Pre-Requisites',
      'Fixture: FX_Plain',
      'Provides fixture capabilities: plain-cap',
      '- Fixture: FX_Bulleted',
      '    Provides fixture capabilities: bulleted-cap',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const { fixtures, categories } = parseQaPlan(plan)
    expect(fixtures).toEqual({
      FX_Plain: { provides: [{ token: 'plain-cap' }] },
      FX_Bulleted: { provides: [{ token: 'bulleted-cap' }] },
    })
    expect(categories).toEqual(['EndToEnd'])
  })

  it('keeps capturing successive bulleted Fixture:/Provides: bullets until the first non-annotation bullet ends the preamble', () => {
    const plan = [
      'Feature QA Plan — Multiple Bulleted Fixtures',
      '',
      '## Pre-Requisites',
      '- Fixture: FX_First',
      '    Provides fixture capabilities: first-cap',
      '- Fixture: FX_Second',
      '    Provides fixture capabilities: second-cap',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const { fixtures, categories, scenarios } = parseQaPlan(plan)
    expect(fixtures).toEqual({
      FX_First: { provides: [{ token: 'first-cap' }] },
      FX_Second: { provides: [{ token: 'second-cap' }] },
    })
    expect(categories).toEqual(['EndToEnd'])
    expect(scenarios).toHaveLength(1)
  })

  // Position guard, mirrored against the "after the preamble" case in the describe
  // block above: when the "- Fixture: Setup" bullet IS the very first bullet in the
  // whole document, it is unambiguously preamble (there is no earlier non-annotation
  // bullet to have already ended it) — so it is captured as a real fixture, not a
  // category, even with no "Provides:" line following it.
  it('treats a "- Fixture: Setup" bullet as a preamble declaration — not a category — when it is the very first bullet in the document', () => {
    const plan = [
      'Feature QA Plan — Category Named Fixture At Start',
      '',
      '- Fixture: Setup',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const { categories, fixtures } = parseQaPlan(plan)
    expect(fixtures).toEqual({ Setup: { provides: [] } })
    expect(categories).not.toContain('Fixture: Setup')
  })

  // A MALFORMED anchor-only bullet ("- Fixture:" with no name) must NOT be swallowed
  // as invisible preamble metadata: it parses to null, so it ends the preamble like
  // ordinary content and stays a visible category, rather than silently emptying the
  // scenario's category. (A genuinely broken annotation is separately flagged by
  // collectCapabilityDiagnostics#malformed_fixture upstream.)
  it('does NOT swallow a malformed nameless "- Fixture:" bullet — it stays a visible category, never vanishes', () => {
    const plan = [
      'Feature QA Plan — Malformed Nameless Fixture Bullet',
      '',
      '- Fixture:',
      '    - Scenario <P1>',
      '        - Step',
      '            - Result',
    ].join('\n')
    const { categories, fixtures, scenarios } = parseQaPlan(plan)
    expect(fixtures).toEqual({})
    expect(categories).toEqual(['Fixture:'])
    expect(scenarios).toHaveLength(1)
    expect(scenarios[0].category).toBe('Fixture:')
  })
})

// Real QPO plans (BCIN-9016) emit leading level-3 declarations as
// `Risk refs:` then `Applies to:` then `Iterates:`. The lift used to consume
// `Applies to:` only when it was the FIRST level-3 line, so that order left
// matrix/iterates empty and turned Risk refs into an executable step.
describe('parseQaPlan — leading level-3 declarations may appear in any order', () => {
  const RISK_FIRST_PLAN = [
    '# Feature QA Plan — Declaration Order',
    '',
    '- Cat',
    '    - Sub',
    '        * <P0> First Library open of a grid report',
    '            - Risk refs: RISK-001',
    '            - Applies to: Library-Report/consumption',
    '            - Iterates: incremental-action = first open',
    '            - From Common Setup CS-1',
    '                - Last Updated is a formatted date',
  ].join('\n')

  it('lifts Applies to: and Iterates: when Risk refs: is the first level-3 line', () => {
    const { scenarios } = parseQaPlan(RISK_FIRST_PLAN)
    expect(scenarios).toHaveLength(1)
    expect(scenarios[0].matrix).toEqual([{ surface: 'Library-Report', mode: 'consumption' }])
    expect(scenarios[0].iterates).toEqual([
      { dimension: 'incremental-action', values: ['first open'] },
    ])
    expect(scenarios[0].steps).toEqual([
      { action: 'From Common Setup CS-1', expected: 'Last Updated is a formatted date' },
    ])
    const haystack = scenarios[0].steps.flatMap((step) => [step.action, step.expected]).join('\n')
    expect(haystack).not.toMatch(/Risk refs/i)
  })
})
