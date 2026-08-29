// Moved (applyRefine half) out of ../refine.apply.test.mjs (batch-7, step 7:
// scenario transformation / apply) — physical home is now
// lib/refine/applyRefine.mjs (policy) + lib/refine/applyRefineBlocks.mjs
// (markdown-editing mechanics, imported internally by applyRefine). The
// clearMatchingProvisional half stays at ../refine.clearMatchingProvisional.test.mjs
// — that function has not moved yet (batch-7 step 8).
import { describe, it, expect } from 'vitest'
import { applyRefine } from '../../lib/refine/applyRefine.mjs'
import { parseDraftScenarioEntries } from '../../lib/reviewContracts/qaPlanValidators.mjs'

// Same fixture convention as parseLintBaseline.test.mjs (4-space-per-level: Plan title,
// then Category/Subcategory/Scenario/Step at 4/8/12/16 spaces).
const BASELINE = ['Plan', '    - Cat', '        - Sub', '            - A <P1>', '                - s', '            - B <P1>', '                - s'].join('\n')

describe('applyRefine', () => {
  it('merge-into produces an audit sidecar entry for the absorbed scenario', () => {
    const { auditSidecar } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'B', disposition: 'merge-into', target_title: 'A', reason: 'late figma shows same flow' },
    ] } })
    expect(auditSidecar.removed[0]).toMatchObject({ removed_title: 'B', disposition: 'merged-into', target_title: 'A' })
  })

  // Additive: the audit sidecar alone doesn't prove the markdown was actually edited —
  // assert the absorbed scenario's block is gone and the surviving target's block stays.
  it('merge-into removes the absorbed scenario block from the plan text and keeps the target', () => {
    const { plan } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'B', disposition: 'merge-into', target_title: 'A', reason: 'late figma shows same flow' },
    ] } })
    expect(plan).not.toContain('B <P1>')
    expect(plan).toContain('A <P1>')
  })

  // Additive: supersede maps to the §4 sidecar's `superseded-by` (not `merge-into`'s own
  // string) and removes the old block the same way merge-into does.
  it('supersede maps to superseded-by and removes the old block', () => {
    const { plan, auditSidecar } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'B <P1>', disposition: 'supersede', target_title: 'A <P1>', reason: 'differently scoped now' },
    ] } })
    expect(auditSidecar.removed[0]).toMatchObject({ removed_title: 'B <P1>', disposition: 'superseded-by', target_title: 'A <P1>' })
    expect(plan).not.toContain('B <P1>')
  })

  // Additive: no-change is inert — plan text byte-identical, no audit entry.
  it('no-change leaves the plan text and audit sidecar untouched', () => {
    const { plan, auditSidecar } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'A', disposition: 'no-change', reason: 'evidence does not touch it' },
      { scenario_title: 'B', disposition: 'no-change', reason: 'evidence does not touch it' },
    ] } })
    expect(plan).toBe(BASELINE)
    expect(auditSidecar.removed).toEqual([])
  })

  // Additive: add appends a new scenario block (category/subcategory/title/Applies-to)
  // and produces no audit entry (adds are not removals).
  it('add appends a new scenario block with an Applies-to line under the given category, and no audit entry', () => {
    const { plan, auditSidecar } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'C <P2>', disposition: 'add', reason: 'new evidence introduces this flow', category: 'Cat', subcategory: 'Sub', new_matrix: ['Library-Report/authoring'] },
    ] } })
    expect(plan).toContain('            - C <P2>')
    expect(plan).toContain('                - Applies to: Library-Report/authoring')
    expect(auditSidecar.removed).toEqual([])
  })

  it('renders Applies-to before the executable action chain', () => {
    const { plan } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      {
        scenario_title: 'C <P2>',
        disposition: 'add',
        reason: 'new evidence introduces this flow',
        category: 'Cat',
        subcategory: 'Sub',
        new_matrix: ['Library-Report/authoring'],
        steps: [{ action: 'Save the report', expected: 'The report persists' }],
      },
    ] } })

    expect(plan.indexOf('Applies to:')).toBeLessThan(plan.indexOf('Save the report'))
  })

  // Additive: the qa-refine-diff schema (task 5.3) does not mandate category/subcategory
  // on `add` rows — falls back to a synthetic category rather than crashing.
  it('add falls back to a default category when the disposition carries none', () => {
    const { plan } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'D <P3>', disposition: 'add', reason: 'new evidence' },
    ] } })
    expect(plan).toContain('    - Refine Additions')
    expect(plan).toContain('            - D <P3>')
  })

  // Binding pin: a disposition whose scenario_title matches NO baseline block must
  // surface as a visible failure, never a silent no-op (audit-vs-plan divergence).
  it('throws a visible failure when a merge-into/supersede scenario_title matches no baseline block', () => {
    expect(() => applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'Nonexistent', disposition: 'merge-into', target_title: 'A', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_NO_MATCH/)
  })
})

// Fix round 1, item 1: real qa_plan_final.md places Category at column 0 (parseQaPlan.mjs's
// level-0 rule and its own fixtures — see parseQaPlan.test.mjs's MINIMAL_PLAN). This is a
// DIFFERENT absolute offset than BASELINE above (which starts categories at 4 spaces).
// buildAddBlock must derive its indent from the baseline's actual category indent rather
// than a hardcoded 4/8/12/16 scheme, or every real `add` parses one level too deep.
const BASELINE_0 = ['Plan', '- Cat', '    - Sub', '        - A <P1>', '            - s', '        - B <P1>', '            - s'].join('\n')

describe('applyRefine — add block indent derived from the baseline (item 1)', () => {
  it('emits the add block relative to the actual (0-based/real-convention) category indent so it parses at the correct topLayer/subcategory levels', () => {
    const { plan } = applyRefine({ baseline: BASELINE_0, dispositions: { dispositions: [
      { scenario_title: 'C <P2>', disposition: 'add', reason: 'new evidence', category: 'Cat', subcategory: 'Sub', new_matrix: ['Library-Report/authoring'] },
    ] } })
    const added = parseDraftScenarioEntries(plan).find((e) => e.title === 'C')
    expect(added).toBeDefined()
    expect(added.topLayer).toBe('Cat')
    expect(added.subcategory).toBe('Sub')
  })

  // Regression guard: the existing 4-space-shifted test fixture (BASELINE above) must
  // keep parsing correctly too — the fix must be relative to EACH baseline's own indent,
  // not hardcode either convention.
  it('also parses at the correct topLayer/subcategory levels for the existing 4-space-shifted test fixture', () => {
    const { plan } = applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'E <P2>', disposition: 'add', reason: 'new evidence', category: 'Cat', subcategory: 'Sub', new_matrix: ['Library-Report/authoring'] },
    ] } })
    const added = parseDraftScenarioEntries(plan).find((e) => e.title === 'E')
    expect(added).toBeDefined()
    expect(added.topLayer).toBe('Cat')
    expect(added.subcategory).toBe('Sub')
  })
})

// Fix round 1, item 2 + item 3: BULLET_RE alone matches category/subcategory/step lines
// too — a scenario_title that collides with one of those (both untagged, unlike a real
// scenario title which always carries a <P#> tag) must never be treated as the block to
// remove. And when the tag-stripped title matches MORE THAN ONE scenario-level line, that
// must surface as a visible ambiguity, never silently resolve to "first match wins".
describe('applyRefine — findScenarioBlock only matches scenario-level lines (items 2 & 3)', () => {
  it('refuses to remove when scenario_title collides with a CATEGORY line\'s text', () => {
    // BASELINE's category is literally named "Cat" (untagged) — a disposition targeting
    // "Cat" must never be resolved against the category line itself.
    expect(() => applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'Cat', disposition: 'merge-into', target_title: 'A', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_NO_MATCH/)
  })

  it('refuses to remove when scenario_title collides with a STEP line\'s text', () => {
    // BASELINE's steps are literally the (untagged) text "s" under both A and B.
    expect(() => applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 's', disposition: 'merge-into', target_title: 'A', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_NO_MATCH/)
  })

  it('throws REFINE_APPLY_AMBIGUOUS_TITLE (naming the title and line numbers) when the tag-stripped title matches more than one scenario line, instead of first-wins', () => {
    const AMBIGUOUS = ['Plan', '    - Cat', '        - Sub', '            - X <P1>', '                - s', '            - X <P2>', '                - s'].join('\n')
    expect(() => applyRefine({ baseline: AMBIGUOUS, dispositions: { dispositions: [
      { scenario_title: 'X', disposition: 'merge-into', target_title: 'Cat', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_AMBIGUOUS_TITLE/)
    try {
      applyRefine({ baseline: AMBIGUOUS, dispositions: { dispositions: [
        { scenario_title: 'X', disposition: 'merge-into', target_title: 'Cat', reason: 'x' },
      ] } })
      expect.unreachable('applyRefine should have thrown')
    } catch (err) {
      expect(err.message).toContain('"X"')
      expect(err.message).toMatch(/lines? 4.*6|lines? 4, ?6/)
    }
  })
})

// Fix round 1, item 4: a disposition value outside add|merge-into|supersede|no-change
// currently falls through every filter untouched — silently inert. applyRefine must
// validate first and throw, naming the bad value and the scenario_title.
describe('applyRefine — validates the disposition vocabulary (item 4)', () => {
  it('throws REFINE_APPLY_UNKNOWN_DISPOSITION for a disposition value outside the known vocabulary', () => {
    expect(() => applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
      { scenario_title: 'A', disposition: 'delete', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_UNKNOWN_DISPOSITION/)
    try {
      applyRefine({ baseline: BASELINE, dispositions: { dispositions: [
        { scenario_title: 'A', disposition: 'delete', reason: 'x' },
      ] } })
      expect.unreachable('applyRefine should have thrown')
    } catch (err) {
      expect(err.message).toContain('"delete"')
      expect(err.message).toContain('"A"')
    }
  })
})

// Fix round 1, item 5 (reviewer Minor 1 fold-in): `add` reuses an EXISTING matching
// category/subcategory section in the baseline (appends the scenario under it) instead
// of always appending a duplicate header — tests both paths.
describe('applyRefine — add reuses an existing matching section (item 5 / reviewer Minor 1)', () => {
  it('appends into the EXISTING baseline section when category+subcategory already match, without duplicating the header', () => {
    const { plan } = applyRefine({ baseline: BASELINE_0, dispositions: { dispositions: [
      { scenario_title: 'C <P2>', disposition: 'add', reason: 'new evidence', category: 'Cat', subcategory: 'Sub', new_matrix: ['Library-Report/authoring'] },
    ] } })
    const lines = plan.split('\n')
    expect(lines.filter((l) => l.trim() === '- Cat')).toHaveLength(1)
    expect(lines.filter((l) => l.trim() === '- Sub')).toHaveLength(1)
    const added = parseDraftScenarioEntries(plan).find((e) => e.title === 'C')
    expect(added).toMatchObject({ topLayer: 'Cat', subcategory: 'Sub' })
  })

  it('appends a brand-new section at the baseline\'s actual category indent when no existing section matches', () => {
    const { plan } = applyRefine({ baseline: BASELINE_0, dispositions: { dispositions: [
      { scenario_title: 'Z <P2>', disposition: 'add', reason: 'new evidence', category: 'New Layer', subcategory: 'New Sub' },
    ] } })
    const lines = plan.split('\n')
    expect(lines).toContain('- New Layer')
    expect(lines).toContain('    - New Sub')
    const added = parseDraftScenarioEntries(plan).find((e) => e.title === 'Z')
    expect(added).toMatchObject({ topLayer: 'New Layer', subcategory: 'New Sub' })
  })
})

const LAST_UPDATED_TITLE_LINE = '        * <P1> Truthy Last Updated renders locale-formatted time beside row and column counts'
const LAST_UPDATED_BASELINE = [
  '- Core Functional Flows',
  '    - Footer presence contract',
  LAST_UPDATED_TITLE_LINE,
  '            - Applies to: Library-Report/consumption',
  '            - Follow CS-1 on the normal grid report when last-update time is present and non-zero.',
  '                - The footer uses a formatted date and time beside row and column counts.',
].join('\n')
const LAST_UPDATED_STEPS = [{
  action: 'Follow CS-1 on the normal grid report when last-update time is present and non-zero.',
  expected: 'The footer uses moment.unix(executionTime) formatted as locale L LTS beside row and column counts.',
}]

describe('applyRefine — same-title supersede replaces the body in place', () => {
  it('keeps the title line byte-identical and replaces nested expected when tagged titles match', () => {
    expect(LAST_UPDATED_BASELINE).not.toContain('executionTime')
    expect(LAST_UPDATED_BASELINE).not.toContain('L LTS')
    const { plan, auditSidecar } = applyRefine({
      baseline: LAST_UPDATED_BASELINE,
      dispositions: { dispositions: [{
        scenario_title: '<P1> Truthy Last Updated renders locale-formatted time beside row and column counts',
        disposition: 'supersede',
        target_title: '<P1> Truthy Last Updated renders locale-formatted time beside row and column counts',
        reason: 'bind the footer oracle to executionTime / L LTS',
        new_matrix: ['Library-Report/consumption'],
        steps: LAST_UPDATED_STEPS,
      }] },
    })
    expect(plan).toContain(LAST_UPDATED_TITLE_LINE)
    expect(plan.split(LAST_UPDATED_TITLE_LINE)).toHaveLength(2)
    expect(plan).toContain('executionTime')
    expect(plan).toContain('L LTS')
    expect(auditSidecar.removed.map((row) => row.removed_title).join('\n'))
      .not.toContain('Truthy Last Updated renders locale-formatted time beside row and column counts')
  })

  it('treats a tagged scenario_title and tag-stripped target_title as the same title', () => {
    const { plan, auditSidecar } = applyRefine({
      baseline: LAST_UPDATED_BASELINE,
      dispositions: { dispositions: [{
        scenario_title: '<P1> Truthy Last Updated renders locale-formatted time beside row and column counts',
        disposition: 'supersede',
        target_title: 'Truthy Last Updated renders locale-formatted time beside row and column counts',
        reason: 'bind the footer oracle to executionTime / L LTS',
        new_matrix: ['Library-Report/consumption'],
        steps: LAST_UPDATED_STEPS,
      }] },
    })
    expect(plan).toContain(LAST_UPDATED_TITLE_LINE)
    expect(plan.split(LAST_UPDATED_TITLE_LINE)).toHaveLength(2)
    expect(plan).toContain('executionTime')
    expect(plan).toContain('L LTS')
    expect(auditSidecar.removed).toEqual([])
  })

  it('throws REFINE_APPLY_AMBIGUOUS_TITLE for same-title supersede when two scenario lines already share that title', () => {
    const AMBIGUOUS = ['Plan', '    - Cat', '        - Sub', '            - X <P1>', '                - s', '            - X <P2>', '                - s'].join('\n')
    expect(() => applyRefine({
      baseline: AMBIGUOUS,
      dispositions: { dispositions: [{
        scenario_title: 'X',
        disposition: 'supersede',
        target_title: 'X',
        reason: 'strengthen in place',
        steps: [{ action: 'Do the thing', expected: 'It works' }],
      }] },
    })).toThrow(/REFINE_APPLY_AMBIGUOUS_TITLE/)
    try {
      applyRefine({
        baseline: AMBIGUOUS,
        dispositions: { dispositions: [{
          scenario_title: 'X',
          disposition: 'supersede',
          target_title: 'X',
          reason: 'strengthen in place',
          steps: [{ action: 'Do the thing', expected: 'It works' }],
        }] },
      })
      expect.unreachable('applyRefine should have thrown')
    } catch (err) {
      expect(err.message).toContain('"X"')
      expect(err.message).toMatch(/lines? 4.*6|lines? 4, ?6/)
    }
  })

  it('throws a visible apply error when same-title supersede has no steps', () => {
    expect(() => applyRefine({
      baseline: LAST_UPDATED_BASELINE,
      dispositions: { dispositions: [{
        scenario_title: '<P1> Truthy Last Updated renders locale-formatted time beside row and column counts',
        disposition: 'supersede',
        target_title: '<P1> Truthy Last Updated renders locale-formatted time beside row and column counts',
        reason: 'would wipe the body',
      }] },
    })).toThrow(/REFINE_APPLY_STEPS_REQUIRED/)
  })
})
