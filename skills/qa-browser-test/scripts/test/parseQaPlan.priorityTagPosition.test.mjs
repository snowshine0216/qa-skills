// Task 5.4b (plan amendment): real qa_plan_final.md drafts use LEADING <P#> tags (BCIN-8337
// final plan: 76/76 leading, zero trailing) while parseQaPlan.mjs's PRIORITY_RE was
// trailing-anchored only (`/<(P[123])>\s*$/`) — every scenario in a real plan silently fell
// through to extractPriority's P2 default with the tag left dangling in the title. This file
// pins the fix: extractPriority recognizes a LEADING (or trailing) <P#> tag, including <P0>
// (previously excluded by the P[123]-only class), strips it cleanly from the title, and
// captures it as the priority. The existing 14 tests in parseQaPlan.test.mjs (all
// trailing-tag fixtures) stay green UNMODIFIED — this file only adds coverage.
import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/test-plan/parseQaPlan.mjs'

// Verbatim from output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md lines 76-89 (real
// production plan, 2026-07-12) — Category at 0-indent `-` (parseQaPlan level 0), Subcategory
// at 4-indent `-` (level 1), Scenario at 8-indent `*` (level 2) with the <P#> tag LEADING the
// scenario text. Copied byte-for-byte via a scripted line dump, never retyped by hand.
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
const BCIN8337_LEADING_PLAN = ['BCIN-8337 Advanced Sort QA Plan', ...BCIN8337_LEADING_BLOCK].join('\n')

describe('parseQaPlan — LEADING <P#> tags (task 5.4b, verbatim BCIN-8337 shape)', () => {
  it('parses both leading-tag scenarios with title stripped clean and priority captured', () => {
    const result = parseQaPlan(BCIN8337_LEADING_PLAN)
    expect(result.scenarios).toHaveLength(2)

    expect(result.scenarios[0].title).toBe('[happy-path] Complete the define-and-apply column-axis metric sort journey end to end')
    expect(result.scenarios[0].priority).toBe('P1')
    expect(result.scenarios[0].category).toBe('EndToEnd')
    expect(result.scenarios[0].subcategory).toBe('End-to-End Column-Axis Metric Sort Journeys')
    // Title must not retain the tag in either raw or stripped form.
    expect(result.scenarios[0].title).not.toContain('<P1>')

    expect(result.scenarios[1].title).toBe('[interruption] Change the chosen metric mid-definition and resume the column-axis metric sort')
    expect(result.scenarios[1].priority).toBe('P2')
    expect(result.scenarios[1].title).not.toContain('<P2>')
  })

  // The old PRIORITY_RE was `<(P[123])>`-only — P0 (real corpus-wide, 65x) silently failed
  // to match and every P0 scenario defaulted to P2 with the tag left in the title. P0 does
  // not appear in BCIN-8337's finalized plan (verified: zero matches), so this fixture is
  // modeled on the SAME verbatim leading shape/indent/bullet convention rather than lifted
  // from that file.
  it('parses a LEADING <P0> scenario: title stripped clean, priority captured as P0', () => {
    const planWithP0 = [
      'Plan',
      '- EndToEnd',
      '    - End-to-End Column-Axis Metric Sort Journeys',
      '        * <P0> [blocker] Column-axis metric sort must never corrupt the underlying report definition',
      '            - Sign in as USR_LibraryAuthor and apply then cancel a column-axis metric sort repeatedly',
      '                - The report definition is byte-identical to its pre-sort state',
    ].join('\n')
    const result = parseQaPlan(planWithP0)
    expect(result.scenarios).toHaveLength(1)
    expect(result.scenarios[0].title).toBe('[blocker] Column-axis metric sort must never corrupt the underlying report definition')
    expect(result.scenarios[0].priority).toBe('P0')
    expect(result.scenarios[0].title).not.toContain('<P0>')
  })

  // A leading tag on the SUBCATEGORY line must propagate to child scenarios exactly like the
  // already-covered trailing case (parseQaPlan.test.mjs: "extracts priority from subcategory
  // line and propagates to child scenarios") — same extractPriority call site, both positions.
  it('extracts a LEADING priority tag from a subcategory line and propagates it to a child scenario with no own tag', () => {
    const planWithSubPriority = [
      'Test Plan',
      '- Category',
      '    * <P1> Subcategory with leading priority',
      '        - Scenario inherits from subcategory',
      '            - Step',
      '                - Result',
      '        - <P3> Scenario with own leading priority',
      '            - Step',
      '                - Result',
    ].join('\n')
    const result = parseQaPlan(planWithSubPriority)
    expect(result.scenarios).toHaveLength(2)
    expect(result.scenarios[0].priority).toBe('P1')
    expect(result.scenarios[0].title).toBe('Scenario inherits from subcategory')
    expect(result.scenarios[1].priority).toBe('P3')
    expect(result.scenarios[1].title).toBe('Scenario with own leading priority')
  })

  // A single plan mixing both conventions (plausible mid-migration) must resolve each
  // scenario independently by its own tag's actual position.
  it('parses a plan mixing a LEADING-tag scenario and a TRAILING-tag scenario correctly', () => {
    const mixedPlan = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        - <P1> Leading Title',
      '            - Step',
      '                - Result',
      '        - Trailing Title <P3>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const result = parseQaPlan(mixedPlan)
    expect(result.scenarios).toHaveLength(2)
    expect(result.scenarios[0]).toMatchObject({ title: 'Leading Title', priority: 'P1' })
    expect(result.scenarios[1]).toMatchObject({ title: 'Trailing Title', priority: 'P3' })
  })
})

// Task 5.4b review (post-approval pin): a line carrying BOTH a leading and a trailing
// <P#> tag is not a documented grammar, but PRIORITY_RE's alternation
// (`^<(P\d+)>\s*|\s*<(P\d+)>\s*$`) deterministically resolves it — JS tries the leading
// branch first, so `.replace()` consumes only the leading tag and leaves the trailing tag
// as literal text in the title. This is disclosed as a PIN of the current behavior, not a
// claim that it is the "right" behavior — it exists so a future reorder of the alternation
// (e.g. to prefer the trailing tag) fails this test instead of silently flipping in
// production.
describe('parseQaPlan — BOTH leading and trailing <P#> tags on one line (task 5.4b review, pin)', () => {
  it('resolves to the LEADING tag; the trailing tag is left as literal text in the title', () => {
    const plan = [
      'Plan',
      '- Cat',
      '    - Sub',
      '        - <P1> Title <P2>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const result = parseQaPlan(plan)
    expect(result.scenarios).toHaveLength(1)
    expect(result.scenarios[0].priority).toBe('P1')
    expect(result.scenarios[0].title).toBe('Title <P2>')
  })
})
