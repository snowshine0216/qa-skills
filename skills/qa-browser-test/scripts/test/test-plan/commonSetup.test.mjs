import { describe, it, expect } from 'vitest'
import { parseCommonSetup, resolveCommonSetupRefs } from '../../lib/test-plan/commonSetup.mjs'

// Task 2.2b (plan amendment 2026-07-11): Common Setup resolution at expansion
// time. Grammar per the Task 2.4 authoring contract text (design doc §3 /
// CONTEXT.md "Common Setup block"): a `## Common Setup` heading in
// Pre-Requisites holding one or more `### CS-N` entries, each followed by a
// flat bullet list of concrete setup steps. Scenario steps reference a block
// via `From Common Setup CS-1 …`.
const PLAN_WITH_CS = `Feature QA Plan

## Pre-Requisites

> No additional fixtures required — the feature exercises existing project objects.

## Common Setup

### CS-1
  - Sign in as {library.default.user}
  - Navigate to {library.default.url}

### CS-2
  - Open the target dashboard in edit mode

## Scenarios
`

describe('parseCommonSetup', () => {
  it('parses CS-N entries with their steps beneath, in order', () => {
    expect(parseCommonSetup(PLAN_WITH_CS)).toEqual([
      {
        id: 'CS-1',
        steps: [
          { action: 'Sign in as {library.default.user}', expected: '' },
          { action: 'Navigate to {library.default.url}', expected: '' },
        ],
      },
      {
        id: 'CS-2',
        steps: [{ action: 'Open the target dashboard in edit mode', expected: '' }],
      },
    ])
  })

  it('supports "*" bullets for steps (matches parseQaPlan bullet convention)', () => {
    const plan = '## Common Setup\n\n### CS-1\n  * Sign in\n  * Open the app\n'
    expect(parseCommonSetup(plan)).toEqual([
      { id: 'CS-1', steps: [{ action: 'Sign in', expected: '' }, { action: 'Open the app', expected: '' }] },
    ])
  })

  it('returns [] when there is no Common Setup block', () => {
    expect(parseCommonSetup('Feature QA Plan\n\n## Pre-Requisites\n\n(none)\n')).toEqual([])
  })

  it('returns [] for empty or missing input', () => {
    expect(parseCommonSetup('')).toEqual([])
    expect(parseCommonSetup(undefined)).toEqual([])
  })

  // Adversarial ship-review finding (item 005, parity-recall-fix): the exhaustive-mode phase4a
  // shard prompt (phaseDescriptions/phase4aExhaustive.mjs's shardCommonSetupPrefix) generates
  // shard-unique Common Setup ids like `CS-p1-1` / `CS-su-p1-1` (a prefix segment PLUS a block
  // number, not the single flat number `CS-1` this grammar originally assumed) — the two-consumer
  // contract (producer: qa-plan-orchestrator's shard prompt; consumer: this file) had drifted out
  // of sync. Real shipped output (BCIN-8337's qa_plan_final.md) contains exactly this shape.
  it('parses a shard-prefixed multi-segment id (e.g. "CS-p1-1") — producer/consumer grammar sync', () => {
    const plan = [
      '## Common Setup',
      '',
      '### CS-p1-1',
      '  - Sign in as an author user',
      '',
      '### CS-p2-4',
      '  - Open the target report',
    ].join('\n')
    expect(parseCommonSetup(plan)).toEqual([
      { id: 'CS-p1-1', steps: [{ action: 'Sign in as an author user', expected: '' }] },
      { id: 'CS-p2-4', steps: [{ action: 'Open the target report', expected: '' }] },
    ])
  })

  it('parses a three-segment shard-prefixed id (e.g. "CS-su-p1-1", the cross-section-safe prefix format)', () => {
    const plan = ['## Common Setup', '', '### CS-su-p1-1', '  - Open the Advanced Sort Editor'].join('\n')
    expect(parseCommonSetup(plan)).toEqual([
      { id: 'CS-su-p1-1', steps: [{ action: 'Open the Advanced Sort Editor', expected: '' }] },
    ])
  })

  it('stops at the flush-left category tree that follows Pre-Requisites with no intervening heading (real qa_plan_final.md shape)', () => {
    // Real documents (e.g. output/qa-plan-orchestrator/BCIN-8211/qa_plan_final.md)
    // go straight from Pre-Requisites content into a flush-left "- Category"
    // bullet tree with NO heading in between. A flush-left bullet must end the
    // Common Setup section, not be swallowed as one more CS-2 step.
    const plan = [
      '## Common Setup',
      '',
      '### CS-1',
      '  - Sign in as an author user',
      '',
      '### CS-2',
      '  - Open the target report',
      '',
      '- EndToEnd',
      '    - Sub',
      '        - Scenario <P1>',
      '            - Step',
      '                - Result',
    ].join('\n')
    const blocks = parseCommonSetup(plan)
    expect(blocks).toEqual([
      { id: 'CS-1', steps: [{ action: 'Sign in as an author user', expected: '' }] },
      { id: 'CS-2', steps: [{ action: 'Open the target report', expected: '' }] },
    ])
  })
})

describe('resolveCommonSetupRefs', () => {
  const CS_BLOCKS = parseCommonSetup(PLAN_WITH_CS)

  it("inlines a referenced CS block's steps in place of the reference, preserving order", () => {
    const steps = [
      { action: 'From Common Setup CS-1', expected: '' },
      { action: 'Click the Sort icon', expected: 'The sort menu opens' },
    ]
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, CS_BLOCKS)
    expect(resolved).toEqual([
      { action: 'Sign in as {library.default.user}', expected: '' },
      { action: 'Navigate to {library.default.url}', expected: '' },
      { action: 'Click the Sort icon', expected: 'The sort menu opens' },
    ])
    expect(warnings).toEqual([])
  })

  it('keeps trailing text on the referencing step as its own step, after the inlined steps', () => {
    const steps = [
      { action: 'From Common Setup CS-2, then click Edit', expected: 'Edit mode is active' },
    ]
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, CS_BLOCKS)
    expect(resolved).toEqual([
      { action: 'Open the target dashboard in edit mode', expected: '' },
      { action: 'then click Edit', expected: 'Edit mode is active' },
    ])
    expect(warnings).toEqual([])
  })

  it('preserves expected text on a pure CS-ref step by attaching it to the last inlined step (Task 2.2b review fix)', () => {
    const steps = [
      { action: 'From Common Setup CS-1', expected: 'The dashboard is visible and ready' },
    ]
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, CS_BLOCKS)
    expect(resolved).toEqual([
      { action: 'Sign in as {library.default.user}', expected: '' },
      { action: 'Navigate to {library.default.url}', expected: 'The dashboard is visible and ready' },
    ])
    expect(warnings).toEqual([])
  })

  it('leaves expected on the trailing step unchanged when the ref has both trailing action text and expected', () => {
    const steps = [
      { action: 'From Common Setup CS-2, then click Edit', expected: 'Edit mode is active' },
    ]
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, CS_BLOCKS)
    expect(resolved).toEqual([
      { action: 'Open the target dashboard in edit mode', expected: '' },
      { action: 'then click Edit', expected: 'Edit mode is active' },
    ])
    expect(warnings).toEqual([])
  })

  it('leaves a pure CS-ref step with empty expected unchanged (no expected to attach)', () => {
    const steps = [{ action: 'From Common Setup CS-2', expected: '' }]
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, CS_BLOCKS)
    expect(resolved).toEqual([{ action: 'Open the target dashboard in edit mode', expected: '' }])
    expect(warnings).toEqual([])
  })

  it('resolves a shard-prefixed multi-segment ref (e.g. "CS-p1-1") with trailing prose — real BCIN-8337 qa_plan_final.md shape', () => {
    const blocks = [{ id: 'CS-p1-1', steps: [{ action: 'Open the Advanced Sort Editor', expected: '' }] }]
    const steps = [
      { action: 'From Common Setup CS-p1-1, opening RPT_ColMetricNoSortData, a Library Report grid with a metric on the column axis and no existing sort data defined', expected: '' },
    ]
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, blocks)
    expect(resolved).toEqual([
      { action: 'Open the Advanced Sort Editor', expected: '' },
      { action: 'opening RPT_ColMetricNoSortData, a Library Report grid with a metric on the column axis and no existing sort data defined', expected: '' },
    ])
    expect(warnings).toEqual([])
  })

  it('resolves a three-segment shard-prefixed ref (e.g. "CS-su-p1-1") with no trailing text', () => {
    const blocks = [{ id: 'CS-su-p1-1', steps: [{ action: 'Sign in', expected: '' }] }]
    const steps = [{ action: 'From Common Setup CS-su-p1-1', expected: 'Ready' }]
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, blocks)
    expect(resolved).toEqual([{ action: 'Sign in', expected: 'Ready' }])
    expect(warnings).toEqual([])
  })

  it('is the identity when there are no CS blocks (plan has no Common Setup section)', () => {
    const steps = [{ action: 'Open the report', expected: 'Report opens' }]
    expect(resolveCommonSetupRefs(steps, [])).toEqual({ steps, warnings: [] })
  })

  it('is the identity when no step references Common Setup', () => {
    const steps = [{ action: 'Open the report', expected: 'Report opens' }]
    expect(resolveCommonSetupRefs(steps, CS_BLOCKS)).toEqual({ steps, warnings: [] })
  })

  it('keeps an unknown ref verbatim and returns a visible warning — never drops, never throws', () => {
    const steps = [{ action: 'From Common Setup CS-9', expected: '' }]
    expect(() => resolveCommonSetupRefs(steps, CS_BLOCKS)).not.toThrow()
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, CS_BLOCKS)
    expect(resolved).toEqual(steps)
    expect(warnings).toHaveLength(1)
    expect(warnings[0].ref).toBe('CS-9')
  })

  it('keeps a step referencing an existing-but-empty CS block verbatim (action + expected preserved) and returns a visible warning — never a silent zero-step resolution (PR #317 review finding)', () => {
    const blocksWithEmpty = [...CS_BLOCKS, { id: 'CS-3', steps: [] }]
    const steps = [{ action: 'From Common Setup CS-3', expected: 'Ready to proceed' }]
    expect(() => resolveCommonSetupRefs(steps, blocksWithEmpty)).not.toThrow()
    const { steps: resolved, warnings } = resolveCommonSetupRefs(steps, blocksWithEmpty)
    expect(resolved).toEqual(steps)
    expect(warnings).toHaveLength(1)
    expect(warnings[0].ref).toBe('CS-3')
    expect(warnings[0].reason).toBe('empty block')
  })

  it('does not mutate the input steps or csBlocks arrays (pure function)', () => {
    const steps = [{ action: 'From Common Setup CS-1', expected: '' }]
    const stepsCopy = JSON.parse(JSON.stringify(steps))
    const blocksCopy = JSON.parse(JSON.stringify(CS_BLOCKS))
    resolveCommonSetupRefs(steps, CS_BLOCKS)
    expect(steps).toEqual(stepsCopy)
    expect(CS_BLOCKS).toEqual(blocksCopy)
  })

  it('handles missing/undefined csBlocks as no blocks (never throws)', () => {
    const steps = [{ action: 'Open the report', expected: 'Report opens' }]
    expect(() => resolveCommonSetupRefs(steps, undefined)).not.toThrow()
    expect(resolveCommonSetupRefs(steps, undefined)).toEqual({ steps, warnings: [] })
  })
})
