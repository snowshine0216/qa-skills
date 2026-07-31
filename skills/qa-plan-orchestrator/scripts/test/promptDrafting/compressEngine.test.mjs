import { describe, it, expect } from 'vitest'
import { validateCompressDispositionShape, groupDuplicateCandidates, filterCompressEligiblePairs, applyCompressGroups, buildPriorityBudgetDiagnostic, parseCompressDispositionResult, validateCompressDispositionMembership } from '../../lib/promptDrafting/compressEngine.mjs'

describe('validateCompressDispositionShape', () => {
  const merge = {
    group_id: 'g0', disposition: 'merge',
    survivor_title: '<P1> Sort ascending — currency',
    merged_titles: ['<P1> Sort ascending — currency', '<P1> Sort ascending — date'],
    iterated_dimension: 'metric-data-type-rows',
    iterated_values: ['currency', 'date'],
    reason: 'identical steps modulo the iterated metric data type',
  }
  it('accepts a well-formed merge', () => {
    expect(validateCompressDispositionShape(merge)).toEqual({ ok: true, errors: [] })
  })
  it('accepts a well-formed keep-separate', () => {
    expect(validateCompressDispositionShape({ group_id: 'g1', disposition: 'keep-separate', reason: 'divergent expected result' }).ok).toBe(true)
  })
  it('rejects an unknown disposition', () => {
    expect(validateCompressDispositionShape({ ...merge, disposition: 'drop' }).ok).toBe(false)
  })
  it('rejects a merge missing iterated_values', () => {
    const bad = { ...merge, iterated_values: [] }
    const res = validateCompressDispositionShape(bad)
    expect(res.ok).toBe(false)
    expect(res.errors.join(' ')).toMatch(/iterated_values/)
  })
  it('rejects a merge missing survivor_title / merged_titles / iterated_dimension / reason', () => {
    expect(validateCompressDispositionShape({ disposition: 'merge' }).ok).toBe(false)
  })
  it('rejects a non-object', () => {
    expect(validateCompressDispositionShape(null).ok).toBe(false)
  })
})

// Item 003 fix round 1, finding 8 (adversarial 3): survivor_title/merged_titles may reference
// titles OUTSIDE the agent's own group — validateCompressDispositionShape only checks shape,
// never membership. A sibling check validates every title (tag-stripped) is a real member of
// the group the agent was actually given.
describe('validateCompressDispositionMembership', () => {
  const group = { gid: 'g0', members: ['<P1> sort ascending — currency', '<P1> sort ascending — date'] }

  it('accepts a well-formed merge whose titles are all group members', () => {
    const disp = {
      group_id: 'g0', disposition: 'merge',
      survivor_title: '<P1> sort ascending — currency',
      merged_titles: ['<P1> sort ascending — currency', '<P1> sort ascending — date'],
      iterated_dimension: 'x', iterated_values: ['currency', 'date'], reason: 'r',
    }
    expect(validateCompressDispositionMembership(disp, group)).toEqual({ ok: true, errors: [] })
  })

  it('is a no-op for keep-separate (no membership to check)', () => {
    expect(validateCompressDispositionMembership({ group_id: 'g0', disposition: 'keep-separate', reason: 'r' }, group)).toEqual({ ok: true, errors: [] })
  })

  it('rejects a survivor_title naming a scenario OUTSIDE the group', () => {
    const disp = {
      group_id: 'g0', disposition: 'merge',
      survivor_title: '<P1> an unrelated scenario from a different group',
      merged_titles: ['<P1> sort ascending — currency', '<P1> sort ascending — date'],
      iterated_dimension: 'x', iterated_values: ['currency', 'date'], reason: 'r',
    }
    const result = validateCompressDispositionMembership(disp, group)
    expect(result.ok).toBe(false)
    expect(result.error ?? result.errors.join(' ')).toContain('an unrelated scenario from a different group')
  })

  it('rejects a merged_titles entry naming a scenario OUTSIDE the group, naming the stray title', () => {
    const disp = {
      group_id: 'g0', disposition: 'merge',
      survivor_title: '<P1> sort ascending — currency',
      merged_titles: ['<P1> sort ascending — currency', '<P1> a scenario from a totally different group'],
      iterated_dimension: 'x', iterated_values: ['currency'], reason: 'r',
    }
    const result = validateCompressDispositionMembership(disp, group)
    expect(result.ok).toBe(false)
    expect((result.errors || [result.error]).join(' ')).toContain('a scenario from a totally different group')
  })
})

describe('groupDuplicateCandidates', () => {
  it('forms connected components (size >= 2) deterministically', () => {
    const pairs = [
      { a: 'A', b: 'B', ratio: 0.9 }, { a: 'B', b: 'C', ratio: 0.85 }, { a: 'D', b: 'E', ratio: 0.82 },
    ]
    expect(groupDuplicateCandidates(pairs)).toEqual([['A', 'B', 'C'], ['D', 'E']])
  })
  it('returns [] when no pairs', () => {
    expect(groupDuplicateCandidates([])).toEqual([])
  })
})

describe('filterCompressEligiblePairs — unchanged merge licence', () => {
  const scenario = ({ title, appliesTo, value, expected, subcategory = 'Delivery' }) => ({
    title,
    subcategory,
    ancestors: ['Core', subcategory],
    block: [
      `        * <P1> ${title}`,
      `            - Applies to: ${appliesTo}`,
      `            - Iterates: delivery-type = ${value}`,
      `            - Select ${value}`,
      `                - ${expected}`,
    ].join('\n'),
  })

  const eligibleA = scenario({ title: 'deliver — snapshot', appliesTo: 'Library-Dashboard/history', value: 'snapshot', expected: 'snapshot delivery is saved' })
  const eligibleB = scenario({ title: 'deliver — email', appliesTo: 'Library-Dashboard/history', value: 'email', expected: 'email delivery is saved' })
  const crossSurface = scenario({ title: 'deliver — workstation', appliesTo: 'Workstation-Dashboard/history', value: 'workstation', expected: 'workstation delivery is saved' })
  const divergentExpected = scenario({ title: 'deliver — disabled', appliesTo: 'Library-Dashboard/history', value: 'disabled', expected: 'the delivery control is hidden' })

  it('keeps same-surface pairs whose steps and expected results differ only by iterated value', () => {
    const pairs = [{ a: eligibleA.title, b: eligibleB.title, ratio: 0.95 }]
    expect(filterCompressEligiblePairs(pairs, [eligibleA, eligibleB])).toEqual(pairs)
  })

  it('filters cross-surface and expected-result-incompatible pairs before grouping or dispatch', () => {
    const pairs = [
      { a: eligibleA.title, b: eligibleB.title, ratio: 0.95 },
      { a: eligibleA.title, b: crossSurface.title, ratio: 0.95 },
      { a: eligibleA.title, b: divergentExpected.title, ratio: 0.95 },
    ]
    expect(filterCompressEligiblePairs(pairs, [eligibleA, eligibleB, crossSurface, divergentExpected]))
      .toEqual([pairs[0]])
  })
})

describe('applyCompressGroups', () => {
  const draft = [
    '- Sorting', '    - Ascending',
    '        - <P1> sort ascending — currency',
    '            - Applies to: Library-Report/grid',
    '            - Iterates: metric-data-type-rows = currency',
    '            - open and sort',
    '        - <P1> sort ascending — date',
    '            - Applies to: Library-Report/grid',
    '            - Iterates: metric-data-type-rows = date',
    '            - open and sort',
  ].join('\n')
  const disp = [{
    group_id: 'g0', disposition: 'merge',
    survivor_title: '<P1> sort ascending — currency',
    merged_titles: ['<P1> sort ascending — currency', '<P1> sort ascending — date'],
    iterated_dimension: 'metric-data-type-rows', iterated_values: ['currency', 'date'],
    reason: 'identical steps modulo metric type',
  }]
  it('keeps the survivor, unions its Iterates values, removes merged blocks, and audits', () => {
    const { plan, auditSidecar } = applyCompressGroups(draft, disp)
    expect(plan).toContain('- Iterates: metric-data-type-rows = currency; date')
    expect(plan).toContain('sort ascending — currency')
    expect(plan).not.toContain('sort ascending — date')
    expect(auditSidecar.round).toBe('phase4c')
    // removed_title/target_title are tag-stripped: validateDraftCoveragePreservation's
    // auditedRemovals() keys off parseDraftScenarioEntries' tag-stripped title (item 003 fix —
    // see qaPlanValidators.mergeAware.test.mjs for the pinned convention).
    expect(auditSidecar.removed).toEqual([
      { removed_title: 'sort ascending — date', disposition: 'merged-into', target_title: 'sort ascending — currency', reason: 'identical steps modulo metric type' },
    ])
  })
  it('is a no-op for keep-separate dispositions', () => {
    const { plan, auditSidecar } = applyCompressGroups(draft, [{ group_id: 'g1', disposition: 'keep-separate', reason: 'divergent' }])
    expect(plan).toBe(draft)
    expect(auditSidecar.removed).toEqual([])
  })

  // Item 003 fix round 1, finding 5: new_applies_to is documented in the qa-compress agent
  // contract and shape-validated by validateCompressDispositionShape, but was never actually
  // applied — the survivor's `Applies to:` line stayed whatever it was pre-merge even when the
  // agent supplied a new one. applyCompressGroups must rewrite it, analogous to how it already
  // rewrites the survivor's `Iterates:` line.
  it('rewrites the survivor\'s Applies to: line when new_applies_to is present', () => {
    const dispWithNewAppliesTo = [{ ...disp[0], new_applies_to: ['Library-Dashboard/grid', 'Workstation-Report/grid'] }]
    const { plan } = applyCompressGroups(draft, dispWithNewAppliesTo)
    expect(plan).toContain('- Applies to: Library-Dashboard/grid; Workstation-Report/grid')
    expect(plan).not.toContain('- Applies to: Library-Report/grid')
  })

  it('leaves the survivor\'s Applies to: line untouched when new_applies_to is absent', () => {
    const { plan } = applyCompressGroups(draft, disp)
    expect(plan).toContain('- Applies to: Library-Report/grid')
  })
})

// Item 003 fix round 1, finding 10 (adversarial 7): rewriteSurvivorIterates (and its
// Applies-to counterpart) previously scanned EVERY line in the survivor's whole subtree — any
// depth — for a bullet matching "Iterates: <dimension> = ...". A STEP line whose own text
// coincidentally contains that exact shape (e.g. an assertion describing UI copy that itself
// reads "Iterates: metric-data-type-rows = ...") would be mistaken for the real metadata line
// and silently rewritten. The fix constrains the match to the scenario's METADATA position — the
// contiguous run of immediate-child bullets right after the title, before the first non-
// Applies-to/non-Iterates bullet (where the Steps section begins) — never any line in the block.
describe('applyCompressGroups: Iterates/Applies-to rewrite is position-constrained (finding 10)', () => {
  const disp = [{
    group_id: 'g0', disposition: 'merge',
    survivor_title: '<P1> sort ascending — currency',
    merged_titles: ['<P1> sort ascending — currency', '<P1> sort ascending — date'],
    iterated_dimension: 'metric-data-type-rows', iterated_values: ['currency', 'date'],
    reason: 'identical steps modulo metric type',
  }]

  it('leaves a coincidental "Iterates: <dimension> = ..." STEP line untouched and inserts a real metadata line instead', () => {
    const draftWithCoincidentalStepText = [
      '- Sorting', '    - Ascending',
      '        - <P1> sort ascending — currency',
      '            - Applies to: Library-Report/grid',
      '            - open and sort',
      '                - Iterates: metric-data-type-rows = wrong-thing (a coincidental step describing UI copy, NOT real metadata)',
      '        - <P1> sort ascending — date',
      '            - Applies to: Library-Report/grid',
      '            - open and sort',
      '                - Iterates: metric-data-type-rows = wrong-thing (a coincidental step describing UI copy, NOT real metadata)',
    ].join('\n')
    const { plan } = applyCompressGroups(draftWithCoincidentalStepText, disp)
    // The coincidental step text survives verbatim, untouched, on the survivor's block.
    expect(plan).toContain('- Iterates: metric-data-type-rows = wrong-thing (a coincidental step describing UI copy, NOT real metadata)')
    // A REAL metadata Iterates line was inserted (not a rewrite-in-place of the coincidental one).
    expect(plan).toContain('- Iterates: metric-data-type-rows = currency; date')
  })

  it('still finds and rewrites a REAL metadata Iterates line that sits immediately after Applies-to (no regression)', () => {
    const draft = [
      '- Sorting', '    - Ascending',
      '        - <P1> sort ascending — currency',
      '            - Applies to: Library-Report/grid',
      '            - Iterates: metric-data-type-rows = currency',
      '            - open and sort',
      '        - <P1> sort ascending — date',
      '            - Applies to: Library-Report/grid',
      '            - Iterates: metric-data-type-rows = date',
      '            - open and sort',
    ].join('\n')
    const { plan } = applyCompressGroups(draft, disp)
    expect(plan).toContain('- Iterates: metric-data-type-rows = currency; date')
    expect((plan.match(/- Iterates: metric-data-type-rows/g) || []).length).toBe(1)   // rewritten in place, not duplicated
  })
})

// Item 003 fix round 1, finding 3 (hunter): a malformed 4c disposition JSON.parse failure must
// surface the agent's identity (agentId + any bridge-reported error), never a bare
// SyntaxError with no way to tell which qa-compress agent produced it.
describe('parseCompressDispositionResult', () => {
  it('parses a well-formed completed result', () => {
    const r = { agentId: 'phase4c-g0', status: 'completed', output: '{"group_id":"g0","disposition":"keep-separate","reason":"r"}' }
    const parsed = parseCompressDispositionResult(r)
    expect(parsed.ok).toBe(true)
    expect(parsed.json).toEqual({ group_id: 'g0', disposition: 'keep-separate', reason: 'r' })
  })

  it('names the agentId + error when the agent itself failed', () => {
    const r = { agentId: 'phase4c-g1', status: 'failed', error: 'bridge timeout', output: '' }
    const parsed = parseCompressDispositionResult(r)
    expect(parsed.ok).toBe(false)
    expect(parsed.error).toContain('phase4c-g1')
    expect(parsed.error).toContain('bridge timeout')
  })

  it('names the agentId + underlying SyntaxError when output is not valid JSON', () => {
    const r = { agentId: 'phase4c-g2', status: 'completed', output: 'not json' }
    const parsed = parseCompressDispositionResult(r)
    expect(parsed.ok).toBe(false)
    expect(parsed.error).toContain('phase4c-g2')
    expect(parsed.error).toMatch(/JSON/i)
  })
})

describe('buildPriorityBudgetDiagnostic', () => {
  it('counts candidate vs compressed scenario tags and classifies the band', () => {
    const candidate = '        - <P1> a\n        - <P1> b\n        - <P1> c'
    const compressed = '        - <P1> a'
    const d = buildPriorityBudgetDiagnostic({ candidateDraft: candidate, compressedDraft: compressed, budget: 2, formula: 'f = ...', now: new Date('2026-07-13T00:00:00Z') })
    expect(d.candidate_count).toBe(3)
    expect(d.compressed_count).toBe(1)
    expect(d.band).toBe('pass')
    expect(d.budget).toBe(2)
    expect(d.formula).toBe('f = ...')
    expect(d.computed_at).toBe('2026-07-13T00:00:00.000Z')
  })
})
