// Task 5.4b (plan amendment): real qa_plan_final.md drafts use LEADING <P#> tags (BCIN-8337
// final plan: 76/76 leading, zero trailing) while refine.mjs's scenario discriminator was
// trailing-anchored only — every disposition against a real plan silently resolved to
// REFINE_APPLY_NO_MATCH. This file pins the fix: isScenarioLine/stripPriorityTag (used by
// matchingScenarioLines/findScenarioBlock inside applyRefine) must recognize a <P#> tag
// (including <P0>, previously excluded by the old P[123]-only class) at EITHER end of the
// scenario-line text, while trailing recognition (applyRefine.test.mjs, 18 tests) stays green
// unmodified. Moved out of ../../refine.priorityTagPosition.test.mjs (batch-7, step 7)
// to mirror applyRefine's new physical home, lib/refine/applyRefine.mjs.
import { describe, it, expect } from 'vitest'
import { applyRefine } from '../../lib/refine/applyRefine.mjs'

// Verbatim from output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md lines 76-89 (real
// production plan, 2026-07-12) — Category at 0-indent `-`, Subcategory at 4-indent `-`,
// Scenario at 8-indent `*` with the <P#> tag LEADING the scenario text, Steps below. Copied
// byte-for-byte (including the em dash and embedded quotes) via a scripted line dump, never
// retyped by hand.
const BCIN8337_LEADING_BLOCK = [
  '- EndToEnd',
  '',
  '    - End-to-End Column-Axis Metric Sort Journeys',
  '        * <P1> [happy-path] Complete the define-and-apply column-axis metric sort journey end to end',
  '            - Sign in as USR_LibraryAuthor on ENV_Library2608 and open RPT_ColMetrics_Primary in edit mode',
  '                - Walk the representative journey named "Define and apply a column-axis metric sort" from the Journey Synthesis Table without stopping — open Advanced Sort for the column axis, choose a metric, choose a row context, choose a direction, and apply',
  '                    - The journey runs from opening the sort editor through the grid reordering by the chosen metric in one continuous pass',
  '                    - Every step in the happy-path chain succeeds in sequence with no dead end before the columns reorder',
  '        * <P2> [interruption] Change the chosen metric mid-definition and resume the column-axis metric sort',
  '            - Sign in as USR_LibraryAuthor on ENV_Library2608 and open RPT_ColMetrics_MultiRowAttr in edit mode',
  '                - Follow the interruption variant of the journey named "Define and apply a column-axis metric sort" — begin defining a column-axis metric sort, switch the chosen metric partway through, then continue to a direction and apply without restarting the definition',
  "                    - The row-context chooser switches to the newly chosen metric's group and auto-selects its first option when the metric is changed partway through the flow",
  '                    - The journey resumes from the switched metric so the user reaches an applied column-axis metric sort with the in-progress definition preserved across the change',
  '',
]
const BCIN8337_LEADING_BASELINE = ['BCIN-8337 Advanced Sort QA Plan', ...BCIN8337_LEADING_BLOCK].join('\n')

describe('applyRefine — LEADING <P#> tags recognized (task 5.4b, verbatim BCIN-8337 shape)', () => {
  it('merge-into finds and removes a LEADING-tag scenario block by its exact (tagged) title', () => {
    const { plan, auditSidecar } = applyRefine({ baseline: BCIN8337_LEADING_BASELINE, dispositions: { dispositions: [
      { scenario_title: '<P2> [interruption] Change the chosen metric mid-definition and resume the column-axis metric sort', disposition: 'merge-into', target_title: '<P1> [happy-path] Complete the define-and-apply column-axis metric sort journey end to end', reason: 'late figma shows same flow' },
    ] } })
    expect(plan).not.toContain('[interruption] Change the chosen metric mid-definition')
    expect(plan).toContain('[happy-path] Complete the define-and-apply column-axis metric sort journey end to end')
    expect(auditSidecar.removed[0]).toMatchObject({ disposition: 'merged-into' })
  })

  // stripPriorityTag's title comparison must strip the LEADING tag too, exactly like it
  // already strips a trailing one — a disposition may name the tag-stripped title.
  it('merge-into also matches when scenario_title omits the leading tag (tag-stripped comparison)', () => {
    const { plan } = applyRefine({ baseline: BCIN8337_LEADING_BASELINE, dispositions: { dispositions: [
      { scenario_title: '[interruption] Change the chosen metric mid-definition and resume the column-axis metric sort', disposition: 'supersede', target_title: 'x', reason: 'differently scoped now' },
    ] } })
    expect(plan).not.toContain('[interruption] Change the chosen metric mid-definition')
  })

  // isScenarioLine must still discriminate correctly on the real shape — the untagged
  // Category/Subcategory lines must never resolve as the block to remove.
  it('does not mistake the untagged Category/Subcategory lines for scenario lines', () => {
    expect(() => applyRefine({ baseline: BCIN8337_LEADING_BASELINE, dispositions: { dispositions: [
      { scenario_title: 'EndToEnd', disposition: 'merge-into', target_title: 'x', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_NO_MATCH/)
    expect(() => applyRefine({ baseline: BCIN8337_LEADING_BASELINE, dispositions: { dispositions: [
      { scenario_title: 'End-to-End Column-Axis Metric Sort Journeys', disposition: 'merge-into', target_title: 'x', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_NO_MATCH/)
  })

  // The old PRIORITY_TAG_RE was `<P[123]>`-only — P0 (real corpus-wide, 65x) silently failed
  // the scenario-line discriminator even in trailing position. P0 does not appear in
  // BCIN-8337's finalized plan (verified: zero matches), so this baseline is modeled on the
  // SAME verbatim leading shape/indent/bullet convention rather than lifted from that file.
  it('recognizes a LEADING <P0> scenario line (P0 excluded by the old P[123]-only class)', () => {
    const baselineWithP0 = [
      'Plan',
      '- EndToEnd',
      '    - End-to-End Column-Axis Metric Sort Journeys',
      '        * <P0> [blocker] Column-axis metric sort must never corrupt the underlying report definition',
      '            - Sign in as USR_LibraryAuthor and apply then cancel a column-axis metric sort repeatedly',
      '                - The report definition is byte-identical to its pre-sort state',
    ].join('\n')
    const { plan } = applyRefine({ baseline: baselineWithP0, dispositions: { dispositions: [
      { scenario_title: '<P0> [blocker] Column-axis metric sort must never corrupt the underlying report definition', disposition: 'supersede', target_title: 'x', reason: 'x' },
    ] } })
    expect(plan).not.toContain('[blocker] Column-axis metric sort must never corrupt')
  })

  // A baseline mid-migration can plausibly mix both conventions — both must resolve
  // independently in the same document.
  it('resolves both a LEADING-tag and a TRAILING-tag scenario in the same baseline', () => {
    const mixed = ['Plan', '    - Cat', '        - Sub', '            - <P1> Leading Title', '                - s', '            - Trailing Title <P2>', '                - s'].join('\n')
    const { plan: afterLeading } = applyRefine({ baseline: mixed, dispositions: { dispositions: [
      { scenario_title: 'Leading Title', disposition: 'merge-into', target_title: 'Trailing Title', reason: 'x' },
    ] } })
    expect(afterLeading).not.toContain('Leading Title')
    expect(afterLeading).toContain('Trailing Title')

    const { plan: afterTrailing } = applyRefine({ baseline: mixed, dispositions: { dispositions: [
      { scenario_title: 'Trailing Title', disposition: 'merge-into', target_title: 'Leading Title', reason: 'x' },
    ] } })
    expect(afterTrailing).not.toContain('Trailing Title')
    expect(afterTrailing).toContain('Leading Title')
  })
})

// buildAddBlock/buildScenarioLines echo `d.scenario_title` verbatim (they never synthesize
// the tag themselves) — the production/native convention is LEADING, so an `add` disposition
// naming a leading-tag title must both render correctly AND remain findable by a later
// disposition, proving isScenarioLine/stripPriorityTag recognize the block it just inserted.
describe('applyRefine — add places a LEADING-tag scenario and it round-trips (task 5.4b)', () => {
  it('adds a leading-tag scenario into the matching existing section, rendered verbatim', () => {
    const { plan } = applyRefine({ baseline: BCIN8337_LEADING_BASELINE, dispositions: { dispositions: [
      { scenario_title: '<P2> [regression] Re-verify column-axis metric sort after the row-context fix', disposition: 'add', reason: 'new evidence', category: 'EndToEnd', subcategory: 'End-to-End Column-Axis Metric Sort Journeys', new_matrix: ['Library-Report/authoring'] },
    ] } })
    expect(plan).toContain('* <P2> [regression] Re-verify column-axis metric sort after the row-context fix')
  })

  it('round-trips: the just-added leading-tag scenario is itself findable by a later merge-into', () => {
    const { plan: afterAdd } = applyRefine({ baseline: BCIN8337_LEADING_BASELINE, dispositions: { dispositions: [
      { scenario_title: '<P2> [regression] Re-verify column-axis metric sort after the row-context fix', disposition: 'add', reason: 'new evidence', category: 'EndToEnd', subcategory: 'End-to-End Column-Axis Metric Sort Journeys', new_matrix: ['Library-Report/authoring'] },
    ] } })
    const { plan: afterMerge } = applyRefine({ baseline: afterAdd, dispositions: { dispositions: [
      { scenario_title: '[regression] Re-verify column-axis metric sort after the row-context fix', disposition: 'merge-into', target_title: '[happy-path] Complete the define-and-apply column-axis metric sort journey end to end', reason: 'folded in' },
    ] } })
    expect(afterMerge).not.toContain('[regression] Re-verify column-axis metric sort after the row-context fix')
    expect(afterMerge).toContain('[happy-path] Complete the define-and-apply column-axis metric sort journey end to end')
  })
})

// Task 5.4b review (post-approval pin): a scenario line carrying BOTH a leading and a
// trailing <P#> tag is not a documented grammar, but PRIORITY_TAG_RE's alternation
// (`^\s*<P\d+>\s*|\s*<P\d+>\s*$`) deterministically resolves it the same way parseQaPlan's
// PRIORITY_RE does — JS tries the leading branch first, so stripPriorityTag consumes only
// the leading tag and leaves the trailing tag as literal text. This is disclosed as a PIN
// of the current behavior, not a claim that it is the "right" behavior — it exists so a
// future reorder of the alternation fails this test instead of silently flipping in
// production. stripPriorityTag isn't exported, so this pins it through the public
// applyRefine surface: a scenario_title must still carry the leftover trailing tag
// ("Title <P2>", not "Title") to match the baseline line's tag-stripped comparison key.
describe('applyRefine — BOTH leading and trailing <P#> tags on one scenario line (task 5.4b review, pin)', () => {
  const baselineWithBothTags = [
    'Plan',
    '    - Cat',
    '        - Sub',
    '            - <P1> Title <P2>',
    '                - Step',
    '                    - Result',
  ].join('\n')

  it('finds the block when scenario_title carries both tags verbatim (leading consumed, trailing left literal on both sides)', () => {
    const { plan } = applyRefine({ baseline: baselineWithBothTags, dispositions: { dispositions: [
      { scenario_title: '<P1> Title <P2>', disposition: 'supersede', target_title: 'x', reason: 'x' },
    ] } })
    expect(plan).not.toContain('Title <P2>')
  })

  it('does NOT find the block by the fully-stripped title alone — the trailing tag is not silently dropped', () => {
    expect(() => applyRefine({ baseline: baselineWithBothTags, dispositions: { dispositions: [
      { scenario_title: 'Title', disposition: 'supersede', target_title: 'x', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_NO_MATCH/)
  })
})

// P1a pre-landing finding: isScenarioLine used an UNANCHORED /<P\d+>/i test — a step
// line whose PROSE happens to mention a <P#>-shaped substring (nowhere near either end
// of the line) was misclassified as scenario-level, letting scenarioBlockBounds compute
// spans at the wrong depth. The discriminator must be anchored to the same
// leading-or-trailing positions as PRIORITY_TAG_RE/stripPriorityTag — a scenario line
// carries the tag at either END, never buried mid-sentence.
describe('applyRefine — isScenarioLine must not match a <P#>-shaped substring buried in prose (P1a)', () => {
  it('a step line whose prose mentions "<P2>" mid-sentence is never mistaken for a scenario line', () => {
    const baseline = [
      'Plan',
      '    - Cat',
      '        - Sub',
      '            - <P1> Real Scenario',
      '                - Steps',
      '                    - verify the <P2> flag renders',
    ].join('\n')
    // Under the old unanchored isScenarioLine, this step's prose text ("verify the
    // <P2> flag renders") round-trips through stripPriorityTag unchanged (no anchor
    // match) on BOTH sides of the comparison, so a disposition naming it verbatim
    // would false-match as a scenario line and get removed. Anchored, it must resolve
    // to REFINE_APPLY_NO_MATCH — the step is not, and was never, a scenario.
    expect(() => applyRefine({ baseline, dispositions: { dispositions: [
      { scenario_title: 'verify the <P2> flag renders', disposition: 'merge-into', target_title: 'Real Scenario', reason: 'x' },
    ] } })).toThrow(/REFINE_APPLY_NO_MATCH/)
  })

  it('real leading-tag and trailing-tag scenario lines still match after anchoring', () => {
    const baseline = [
      'Plan',
      '    - Cat',
      '        - Sub',
      '            - <P1> Leading Title',
      '                - verify the <P2> flag renders',
      '            - Trailing Title <P2>',
      '                - s',
    ].join('\n')
    const { plan: afterLeading } = applyRefine({ baseline, dispositions: { dispositions: [
      { scenario_title: 'Leading Title', disposition: 'supersede', target_title: 'x', reason: 'x' },
    ] } })
    expect(afterLeading).not.toContain('Leading Title')
    expect(afterLeading).toContain('Trailing Title')

    const { plan: afterTrailing } = applyRefine({ baseline, dispositions: { dispositions: [
      { scenario_title: 'Trailing Title', disposition: 'supersede', target_title: 'x', reason: 'x' },
    ] } })
    expect(afterTrailing).not.toContain('Trailing Title')
    expect(afterTrailing).toContain('Leading Title')
  })
})
