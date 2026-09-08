import { describe, it, expect } from 'vitest'
import { validateVocabulary, validateSpineCoverage, augmentSpineMappingFromDraft, SPINE_DISPOSITION_KEYS } from '../../lib/spine/spineCoverageValidator.mjs'

const platformMatrix = [
  { token: 'Library-Report', modes: ['authoring', 'consumption'], def: '…' },
  { token: 'Workstation-Report', modes: ['authoring'], def: '…' },
]

describe('validateVocabulary', () => {
  it('passes legal (token, mode) tuples', () => {
    const scen = [{ matrix: [{ surface: 'Library-Report', mode: 'authoring' }] }]
    expect(validateVocabulary(scen, platformMatrix)).toEqual({ ok: true, failures: [] })
  })
  it('fails a mode not in the token modes (phantom pair)', () => {
    const scen = [{ matrix: [{ surface: 'Workstation-Report', mode: 'consumption' }] }]
    const r = validateVocabulary(scen, platformMatrix)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/Workstation-Report\/consumption/)
  })
  it('fails a token absent from the menu', () => {
    const scen = [{ matrix: [{ surface: 'BIWeb-Report', mode: 'consumption' }] }]
    expect(validateVocabulary(scen, platformMatrix).ok).toBe(false)
  })

  const dimensions = [{ id: 'object-type', values: ['Metric', 'Attribute'] }]

  it('passes an on-menu Iterates dimension + values', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric'] }] }]
    expect(validateVocabulary(scen, platformMatrix, dimensions)).toEqual({ ok: true, failures: [] })
  })
  it('hard-fails an off-menu Iterates dimension id', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'not-a-dimension', values: ['Metric'] }] }]
    const r = validateVocabulary(scen, platformMatrix, dimensions)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/not-a-dimension/)
  })
  it('hard-fails an on-menu dimension with an off-menu value', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Consolidation'] }] }]
    const r = validateVocabulary(scen, platformMatrix, dimensions)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type = Consolidation/)
  })

  // Adversarial-review finding: the spineValueString unwrap added `.map()` on
  // `d.values`, which — unlike every for-of loop in this same file, and unlike
  // the equivalent guard in spineTaxonomyCoverage.mjs/capabilityProvenance.mjs
  // — was not guarded with Array.isArray. A dimension whose `values` field is a
  // malformed non-array truthy value (e.g. a typo'd bare string) used to be
  // silently wrong (Set of characters via string iteration) but never crashed;
  // `.map` throws TypeError on a non-array, turning a soft-failure into a
  // run-ending exception in a pure validator with no caller-side try/catch.
  it('does not throw on a dimension whose values field is malformed (non-array) — degrades to an empty menu, like every other dimension reader in this file', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'foo', values: ['bar'] }] }]
    const malformedDimensions = [{ id: 'foo', values: 'bar' }]
    expect(() => validateVocabulary(scen, platformMatrix, malformedDimensions)).not.toThrow()
    const r = validateVocabulary(scen, platformMatrix, malformedDimensions)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/foo = bar/)
  })

  it('accepts an Iterates value from an object-form spine menu without changing the source spine', () => {
    const objectDimensions = [{ id: 'object-type', values: [{ value: 'Metric', source: 'resolver' }] }]
    const scenario = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric'] }] }]
    expect(validateVocabulary(scenario, platformMatrix, objectDimensions)).toEqual({ ok: true, failures: [] })
    expect(objectDimensions).toEqual([{ id: 'object-type', values: [{ value: 'Metric', source: 'resolver' }] }])
  })

  it('accepts string and object-form values together in an Iterates spine menu', () => {
    const mixedDimensions = [{ id: 'object-type', values: ['Metric', { value: 'Attribute', source: 'resolver' }] }]
    const scenario = [{ matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric', 'Attribute'] }] }]
    expect(validateVocabulary(scenario, platformMatrix, mixedDimensions)).toEqual({ ok: true, failures: [] })
  })
})

describe('validateSpineCoverage', () => {
  const spine = {
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    interactions: [{ id: 'subtotal-x-hierarchy' }],
  }
  it('passes when every value + interaction maps to a scenario that PROVES the value or a justified disposition', () => {
    const scenarios = [{ title: 'Sort integer metric', steps: [{ action: 'sort an Integer metric column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'metric-data-type:Integer': 'Sort integer metric', 'subtotal-x-hierarchy': 'Subtotal inside hierarchical sort' }
    const spineWithDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithDisp, scenarios, mapping).ok).toBe(true)
  })
  it('fails an unmapped, undisposed value row', () => {
    const mapping = { 'metric-data-type:Integer': 'x' }
    const r = validateSpineCoverage(spine, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML|subtotal-x-hierarchy/)
  })

  // Item 1: spec §4 requires unconfirmed/out-of-scope/deferred dispositions to
  // be JUSTIFIED (mirrors coveragePreservationAudit.mjs's `if (!row.reason)
  // failures.push('missing reason')`). A disposed row with no/empty reason
  // must fail — not silently count as covered.
  it('fails a disposed row with no reason (unjustified disposition), naming the row id and the missing reason', () => {
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithBadDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML' }] }
    const r = validateSpineCoverage(spineWithBadDisp, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML/)
    expect(r.failures.join(' ')).toMatch(/reason/i)
  })

  it('fails a disposed row with an empty-string reason (unjustified disposition)', () => {
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithBadDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: '' }] }
    const r = validateSpineCoverage(spineWithBadDisp, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML/)
    expect(r.failures.join(' ')).toMatch(/reason/i)
  })

  it('passes (as today) a disposed row alongside an enumerated value row', () => {
    const scenarios = [
      { title: 'Integer sort', steps: [], matrix: [], iterates: [] },
      { title: 'Subtotal', steps: [], matrix: [], iterates: [] },
    ]
    const mapping = { 'metric-data-type:Integer': 'Integer sort', 'subtotal-x-hierarchy': 'Subtotal' }
    const spineWithGoodDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithGoodDisp, scenarios, mapping).ok).toBe(true)
  })

  it('is not ok when the only uncovered issue is an implementation-token value skip SetTemplate', () => {
    const tokenSpine = {
      dimensions: [{ id: 'template-prompt-save-as', values: ['skip SetTemplate'] }],
      interactions: [],
    }
    const scenarios = [{
      title: 'skip SetTemplate keeps the prompt',
      steps: [{ action: 'save without replacing the template', expected: 'skip SetTemplate' }],
      matrix: [],
      iterates: [],
    }]
    const mapping = { 'template-prompt-save-as:skip SetTemplate': 'skip SetTemplate keeps the prompt' }
    const r = validateSpineCoverage(tokenSpine, scenarios, mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join('\n')).toContain('skip SetTemplate')
  })

  // Item 2: spec §4 / CONTEXT.md / the sidecar enum consistently use kebab-case
  // disposition keys (`out-of-scope`), not snake_case. Exact keys only — no
  // dual acceptance of `out_of_scope`.
  it('recognizes exactly the spec §4 kebab-case disposition key set', () => {
    expect(SPINE_DISPOSITION_KEYS).toEqual(['unconfirmed', 'out-of-scope', 'deferred'])
  })

  it('does NOT recognize the snake_case out_of_scope key (kebab-case out-of-scope only)', () => {
    const mapping = { 'metric-data-type:Integer': 'x', 'subtotal-x-hierarchy': 'y' }
    const spineWithSnakeKey = { ...spine, out_of_scope: [{ id: 'metric-data-type:HTML', reason: 'excluded' }] }
    const r = validateSpineCoverage(spineWithSnakeKey, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML/)
  })

  it('recognizes the kebab-case out-of-scope key', () => {
    const scenarios = [
      { title: 'Integer sort', steps: [], matrix: [], iterates: [] },
      { title: 'Subtotal', steps: [], matrix: [], iterates: [] },
    ]
    const mapping = { 'metric-data-type:Integer': 'Integer sort', 'subtotal-x-hierarchy': 'Subtotal' }
    const spineWithKebabKey = { ...spine, 'out-of-scope': [{ id: 'metric-data-type:HTML', reason: 'excluded' }] }
    expect(validateSpineCoverage(spineWithKebabKey, scenarios, mapping).ok).toBe(true)
  })
})

describe('validateSpineCoverage — platform-leg primary surface covered via Applies-to (item 005 seventh defect)', () => {
  // The primary platform surface is covered by every scenario's `Applies to:` line (parsed into
  // scenario.matrix), never by an explicit `Iterates:` and never named in a title/step. The prior
  // shortcut checked `appliesToBlob.includes("platform-leg:Library-Report")` against a blob of
  // `surface/mode` tokens — which never matches — so the primary surface was falsely flagged
  // uncovered once the draft was clean enough not to mis-parse a bare Applies-to line as a title.
  it('covers a platform-leg value proven only by a scenario that Applies-to that surface (no iteration, no title mention, no mapping)', () => {
    const spine = {
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring', 'consumption'] }],
      dimensions: [{ id: 'platform-leg', values: ['Library-Report'] }],
      interactions: [],
    }
    const scenarios = [
      { title: 'Column-axis metric sort reorders columns ascending', steps: [], matrix: [{ surface: 'Library-Report', mode: 'authoring' }], iterates: [] },
    ]
    const r = validateSpineCoverage(spine, scenarios, {})
    expect(r.failures).toEqual([])
    expect(r.ok).toBe(true)
  })

  it('still reports a platform-leg value that is neither applied-to, iterated, mapped, nor disposed', () => {
    const spine = {
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }, { token: 'BI-Web-Report', modes: ['consumption'] }],
      dimensions: [{ id: 'platform-leg', values: ['Library-Report', 'BI-Web-Report'] }],
      interactions: [],
    }
    const scenarios = [
      { title: 'x', steps: [], matrix: [{ surface: 'Library-Report', mode: 'authoring' }], iterates: [] },
    ]
    const r = validateSpineCoverage(spine, scenarios, {})
    expect(r.failures.some((f) => f.includes('platform-leg:Library-Report'))).toBe(false)
    expect(r.failures.some((f) => f.includes('platform-leg:BI-Web-Report'))).toBe(true)
  })

  it('does NOT falsely cover a non-platform value that is only a substring of a surface token (exact token match required)', () => {
    const spine = {
      platform_matrix: [{ token: 'BI-Web-Report', modes: ['consumption'] }],
      dimensions: [{ id: 'axis-label', values: ['Web'] }],
      interactions: [],
    }
    const scenarios = [{ title: 'x', steps: [], matrix: [{ surface: 'BI-Web-Report', mode: 'consumption' }], iterates: [] }]
    const r = validateSpineCoverage(spine, scenarios, {})
    expect(r.failures.some((f) => f.includes('axis-label:Web'))).toBe(true)
  })

  // Ship-review finding (both pre-landing reviewers + the drift check independently flagged this):
  // the Applies-to skip must be scoped to the platform-leg dimension. Without scoping, an unrelated
  // dimension whose VALUE happens to exactly equal a surface token string would be falsely treated
  // as covered, even though nothing in the draft actually iterates/proves that dimension's value —
  // it would just coincidentally collide with a platform surface name.
  it('does NOT falsely cover a non-platform-leg dimension value that exactly matches a surface token (dimension-scoped, not global)', () => {
    const spine = {
      platform_matrix: [{ token: 'Workstation', modes: ['authoring'] }],
      dimensions: [{ id: 'object-type', values: ['Workstation'] }],
      interactions: [],
    }
    const scenarios = [{ title: 'x', steps: [], matrix: [{ surface: 'Workstation', mode: 'authoring' }], iterates: [] }]
    const r = validateSpineCoverage(spine, scenarios, {})
    expect(r.failures.some((f) => f.includes('object-type:Workstation'))).toBe(true)
  })
})

describe('validateSpineCoverage — per-value proof (item 003, ADR 0018)', () => {
  const spine = { dimensions: [{ id: 'object-type', values: ['Metric', 'Attribute'] }], interactions: [{ id: 'subtotal-x-hierarchy' }] }

  it('accepts a value row iterated by a live mapped scenario', () => {
    const scenarios = [{ title: 'Sort every object type', steps: [{ action: 'for each declared value, sort', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric', 'Attribute'] }] }]
    const mapping = { 'object-type:Metric': 'Sort every object type', 'object-type:Attribute': 'Sort every object type', 'subtotal-x-hierarchy': 'Sort every object type' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('accepts a value row enumerated (value named verbatim in a step) by a live mapped scenario', () => {
    const scenarios = [
      { title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort Attribute', steps: [{ action: 'sort an Attribute column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'object-type:Attribute': 'Sort Attribute', 'subtotal-x-hierarchy': 'Sort Metric' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('REJECTS a mapped-but-undeclared value row with a distinct message', () => {
    const scenarios = [{ title: 'Sort something', steps: [{ action: 'sort a column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'object-type:Metric': 'Sort something', 'object-type:Attribute': 'Sort something', 'subtotal-x-hierarchy': 'Sort something' }
    const r = validateSpineCoverage(spine, scenarios, mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Metric.*Sort something.*neither names nor iterates/)
  })

  it('REJECTS a value row whose mapping title matches no live scenario (placeholder id-as-title)', () => {
    const mapping = { 'object-type:Metric': 'object-type:Metric', 'object-type:Attribute': 'object-type:Attribute', 'subtotal-x-hierarchy': 'x' }
    const r = validateSpineCoverage(spine, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/object-type:Metric/)
  })

  it('accepts a disposition row when the mapping fails to prove it (disposition rescues)', () => {
    const scenarios = [{ title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] }]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'subtotal-x-hierarchy': 'Sort Metric' }
    const withDisp = { ...spine, 'out-of-scope': [{ id: 'object-type:Attribute', reason: 'legacy only' }] }
    expect(validateSpineCoverage(withDisp, scenarios, mapping).ok).toBe(true)
  })

  it('keeps interaction rows on the mapping-presence rule (no per-value proof required)', () => {
    const scenarios = [
      { title: 'Sort Metric', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort Attribute', steps: [{ action: 'sort an Attribute column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort Metric', 'object-type:Attribute': 'Sort Attribute', 'subtotal-x-hierarchy': 'any placeholder title' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('covers a string-form value from its mapped scenario', () => {
    const stringSpine = { dimensions: [{ id: 'object-type', values: ['Metric'] }], interactions: [] }
    const scenarios = [{ title: 'Sort Metric', steps: [], matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric'] }] }]
    expect(validateSpineCoverage(stringSpine, scenarios, { 'object-type:Metric': 'Sort Metric' })).toEqual({ ok: true, failures: [] })
  })

  it('covers an object-form value from its mapped scenario without mutating the spine', () => {
    const objectSpine = { dimensions: [{ id: 'object-type', values: [{ value: 'Metric', source: 'resolver' }] }], interactions: [] }
    const scenarios = [{ title: 'Sort Metric', steps: [], matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric'] }] }]
    expect(validateSpineCoverage(objectSpine, scenarios, { 'object-type:Metric': 'Sort Metric' })).toEqual({ ok: true, failures: [] })
    expect(objectSpine).toEqual({ dimensions: [{ id: 'object-type', values: [{ value: 'Metric', source: 'resolver' }] }], interactions: [] })
  })

  it('covers mixed string and object-form values from their mapped scenarios', () => {
    const mixedSpine = { dimensions: [{ id: 'object-type', values: ['Metric', { value: 'Attribute', source: 'resolver' }] }], interactions: [] }
    const scenarios = [{ title: 'Sort values', steps: [], matrix: [], iterates: [{ dimension: 'object-type', values: ['Metric', 'Attribute'] }] }]
    const mapping = { 'object-type:Metric': 'Sort values', 'object-type:Attribute': 'Sort values' }
    expect(validateSpineCoverage(mixedSpine, scenarios, mapping)).toEqual({ ok: true, failures: [] })
  })

  // Review finding 2 (latent, item 003): per-value proof must be robust to duplicate
  // scenario titles. A naive `Map(scens.map(s => [s.title, s]))` keeps only the LAST
  // scenario with a given title (last-write-wins), so correctness would depend on Map
  // insertion order rather than on which same-titled scenario the mapping intended.
  // Both orderings below must accept the row — proof must come from ANY scenario
  // sharing the mapped title, not just whichever one happens to win the Map slot.
  it('accepts a value row proven by the SECOND of two identically-titled scenarios (the ordering last-write-wins would happen to pass)', () => {
    const scenarios = [
      { title: 'Sort duplicate', steps: [{ action: 'sort a column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort duplicate', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort duplicate', 'object-type:Attribute': 'x', 'subtotal-x-hierarchy': 'Sort duplicate' }
    const withDisp = { ...spine, 'out-of-scope': [{ id: 'object-type:Attribute', reason: 'not needed' }] }
    expect(validateSpineCoverage(withDisp, scenarios, mapping).ok).toBe(true)
  })

  it('accepts a value row proven by the FIRST of two identically-titled scenarios (the mirror ordering last-write-wins would FAIL)', () => {
    const scenarios = [
      { title: 'Sort duplicate', steps: [{ action: 'sort a Metric column', expected: 'ok' }], matrix: [], iterates: [] },
      { title: 'Sort duplicate', steps: [{ action: 'sort a column', expected: 'ok' }], matrix: [], iterates: [] },
    ]
    const mapping = { 'object-type:Metric': 'Sort duplicate', 'object-type:Attribute': 'x', 'subtotal-x-hierarchy': 'Sort duplicate' }
    const withDisp = { ...spine, 'out-of-scope': [{ id: 'object-type:Attribute', reason: 'not needed' }] }
    expect(validateSpineCoverage(withDisp, scenarios, mapping).ok).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Item 005 (fourth live defect, BCIN-8337): in EXHAUSTIVE mode the ledger's
// Scenario Mapping Table is authored in phase 3, BEFORE phase 4a births the
// per-value scenarios — so `<dim>:<value>` rows carry the phase-3 seed
// placeholder (title === id, toLedgerCandidate in runPhase.mjs) that resolves
// to no live scenario, and validateSpineCoverage fails "no scenario mapping"
// even though the draft carries exact Iterates proof. augmentSpineMappingFrom-
// Draft mechanically derives `<dim>:<value> -> <scenario title>` entries from
// the draft's own scenarios (iterates naming the value, else value verbatim in
// a scenario TITLE per the enumerated-proof rule — never step text). A ledger
// entry that resolves to a live scenario keeps precedence; only ABSENT ids and
// DANGLING entries (title matches no live scenario — the stale indirection
// exhaustive mode invalidates) are filled. validateSpineCoverage itself is
// unchanged — the per-value proof still requires iterate/name, so deriving the
// mapping from the same draft doesn't weaken proof.
// ---------------------------------------------------------------------------

describe('augmentSpineMappingFromDraft (item 005 — exhaustive-mode mapping augmentation)', () => {
  // The live 6-row failure shape: platform-leg proven by a g5 merge-survivor's
  // multi-value Iterates + an old-Web candidate named in its title; settings-
  // persistence x3 proven by per-value Iterates. All six ledger entries are
  // phase-3 placeholders (title === id) that resolve to no live scenario.
  const liveSpine = {
    dimensions: [
      { id: 'platform-leg', values: ['Workstation', 'Developer', 'old-Web'] },
      { id: 'settings-persistence', values: ['default setting', 'changed setting persisted across reopen', 'checkbox default/persistence'] },
    ],
    interactions: [],
  }
  const liveScenarios = [
    { title: 'Advanced sort parity across desktop clients', steps: [{ action: 'sort', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'platform-leg', values: ['Workstation', 'Developer'] }] },
    { title: 'Advanced sort on old-Web report grid', steps: [{ action: 'sort', expected: 'ok' }], matrix: [], iterates: [] },
    { title: 'Persistence — default setting', steps: [{ action: 'open', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'settings-persistence', values: ['default setting'] }] },
    { title: 'Persistence — changed setting', steps: [{ action: 'change+reopen', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'settings-persistence', values: ['changed setting persisted across reopen'] }] },
    { title: 'Persistence — checkbox', steps: [{ action: 'toggle', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'settings-persistence', values: ['checkbox default/persistence'] }] },
  ]
  const placeholderMapping = Object.fromEntries(
    liveSpine.dimensions.flatMap((d) => d.values.map((v) => [`${d.id}:${v}`, `${d.id}:${v}`])),
  )

  it('REPRODUCES the live failure: placeholder mapping fails all 6 rows despite exact Iterates/title proof in the draft', () => {
    const r = validateSpineCoverage(liveSpine, liveScenarios, placeholderMapping)
    expect(r.ok).toBe(false)
    expect(r.failures.length).toBe(6)
    expect(r.failures.join(' ')).toMatch(/platform-leg:old-Web/)
    expect(r.failures.join(' ')).toMatch(/settings-persistence:default setting/)
  })

  it('FIXES the live failure: the augmented mapping passes validateSpineCoverage (validator itself unchanged)', () => {
    const augmented = augmentSpineMappingFromDraft(liveSpine, liveScenarios, placeholderMapping)
    expect(validateSpineCoverage(liveSpine, liveScenarios, augmented).ok).toBe(true)
  })

  it('derives from iterates naming the value, and from value-verbatim-in-TITLE (enumerated-proof rule)', () => {
    const augmented = augmentSpineMappingFromDraft(liveSpine, liveScenarios, {})
    expect(augmented['platform-leg:Workstation']).toBe('Advanced sort parity across desktop clients')
    expect(augmented['platform-leg:Developer']).toBe('Advanced sort parity across desktop clients')
    expect(augmented['platform-leg:old-Web']).toBe('Advanced sort on old-Web report grid')   // title-verbatim
    expect(augmented['settings-persistence:default setting']).toBe('Persistence — default setting')
  })

  it('LEDGER precedence: an entry resolving to a live scenario is kept, even when another scenario also iterates the value', () => {
    const spine = { dimensions: [{ id: 'd', values: ['V1'] }], interactions: [] }
    const scenarios = [
      { title: 'Curated ledger scenario', steps: [], matrix: [], iterates: [{ dimension: 'd', values: ['V1'] }] },
      { title: 'Other deriving scenario', steps: [], matrix: [], iterates: [{ dimension: 'd', values: ['V1'] }] },
    ]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, { 'd:V1': 'Curated ledger scenario' })
    expect(augmented['d:V1']).toBe('Curated ledger scenario')
  })

  it('keeps a LIVE-but-unproving ledger mapping (surfaces as "mapped but not proven", never silently patched)', () => {
    const spine = { dimensions: [{ id: 'd', values: ['V1'] }], interactions: [] }
    const scenarios = [
      { title: 'Live but wrong', steps: [], matrix: [], iterates: [] },              // live title, proves nothing
      { title: 'Proving scenario', steps: [], matrix: [], iterates: [{ dimension: 'd', values: ['V1'] }] },
    ]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, { 'd:V1': 'Live but wrong' })
    expect(augmented['d:V1']).toBe('Live but wrong')
    const r = validateSpineCoverage(spine, scenarios, augmented)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/neither names nor iterates/)
  })

  it('adds an entry for an id the ledger mapping is MISSING entirely', () => {
    const spine = { dimensions: [{ id: 'd', values: ['V1'] }], interactions: [] }
    const scenarios = [{ title: 'Proving scenario', steps: [], matrix: [], iterates: [{ dimension: 'd', values: ['V1'] }] }]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, {})
    expect(augmented['d:V1']).toBe('Proving scenario')
  })

  it('does NOT derive from step text (title/iterates only) — an unprovable row stays uncovered', () => {
    const spine = { dimensions: [{ id: 'd', values: ['V1'] }], interactions: [] }
    const scenarios = [{ title: 'Unrelated title', steps: [{ action: 'mentions V1 in a step only', expected: 'ok' }], matrix: [], iterates: [] }]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, {})
    expect(augmented['d:V1']).toBeUndefined()
    expect(validateSpineCoverage(spine, scenarios, augmented).ok).toBe(false)
  })

  it('never mutates the input mapping (returns a new object)', () => {
    const spine = { dimensions: [{ id: 'd', values: ['V1'] }], interactions: [] }
    const scenarios = [{ title: 'Proving scenario', steps: [], matrix: [], iterates: [{ dimension: 'd', values: ['V1'] }] }]
    const input = Object.freeze({ 'other:id': 'kept' })
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, input)
    expect(input['d:V1']).toBeUndefined()
    expect(augmented['d:V1']).toBe('Proving scenario')
    expect(augmented['other:id']).toBe('kept')
  })

  it('leaves interaction rows untouched (mapping-presence semantics, no per-value derivation)', () => {
    const spine = { dimensions: [], interactions: [{ id: 'subtotal-x-hierarchy' }] }
    const scenarios = [{ title: 'subtotal-x-hierarchy exerciser', steps: [], matrix: [], iterates: [] }]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, {})
    expect(augmented['subtotal-x-hierarchy']).toBeUndefined()
  })

  // Title derivation and `scenarioProvesValue` share one substring rule, so a
  // derived row proves ITSELF — the mapping is the gate's only witness. That is
  // tolerable for a real value (some scenario genuinely names it) but not for a
  // degenerate one: `''.includes` is true of every title, so an empty dimension
  // value would silently mark itself covered by whatever scenario came first.
  // Since item 005's augmentation now runs in legacy mode too — the mode live
  // runs use — this has to fail closed.
  it('never derives a mapping for an empty or whitespace-only dimension value', () => {
    const spine = { dimensions: [{ id: 'd', values: ['', '   '] }], interactions: [] }
    const scenarios = [{ title: 'Some unrelated scenario', steps: [], matrix: [], iterates: [] }]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, {})
    expect(augmented['d:']).toBeUndefined()
    expect(augmented['d:   ']).toBeUndefined()
  })

  it('still derives a degenerate value when a scenario ITERATES it explicitly (declared, not coincidental)', () => {
    const spine = { dimensions: [{ id: 'd', values: [''] }], interactions: [] }
    const scenarios = [{ title: 'Unrelated', steps: [], matrix: [], iterates: [{ dimension: 'd', values: [''] }] }]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, {})
    expect(augmented['d:']).toBe('Unrelated')
  })
})

// ---------------------------------------------------------------------------
// BCIN-8194: coverageSpine.mjs documents dimensions[].values[] entries as
// "bare strings (legacy) OR value-metadata objects (Task 4B — role/equivalence
// fields per valueEquivalence.mjs)", and expandSpineToLedgerRows already
// unwraps via spineValueString. This file never did, so a rich-object value
// row rendered its id as `<dim>:[object Object]` (template-literal object
// coercion) in every failure message, AND silently broke the underlying
// checks that compare `v` against real strings (validateVocabulary's menu
// Set, scenarioProvesValue's `.includes(value)`, augmentSpineMappingFromDraft's
// title/iterates derivation) — a rich-object spine round could never pass
// phase 6 regardless of what the draft actually proved.
// ---------------------------------------------------------------------------
describe('rich value-metadata objects (Task 4B shape, ADR — spineValueString unwrapping)', () => {
  const richDimensions = [
    {
      id: 'email-notification-toggle-state',
      values: [
        { value: 'enabled', role: 'representative', reason: 'default state', evidence_ids: ['AC2'] },
        { value: 'disabled', role: 'representative', reason: 'off state', evidence_ids: ['AC3'] },
      ],
    },
  ]

  it('validateVocabulary: accepts a plain-string Iterates value against a rich-object dimension menu', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'email-notification-toggle-state', values: ['enabled'] }] }]
    expect(validateVocabulary(scen, [], richDimensions)).toEqual({ ok: true, failures: [] })
  })

  it('validateVocabulary: still rejects a genuinely off-menu value against a rich-object dimension menu', () => {
    const scen = [{ matrix: [], iterates: [{ dimension: 'email-notification-toggle-state', values: ['bogus'] }] }]
    const r = validateVocabulary(scen, [], richDimensions)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/email-notification-toggle-state = bogus/)
  })

  it('validateSpineCoverage: renders the actual value string (never [object Object]) for an unmapped rich-object value row', () => {
    const spine = { dimensions: richDimensions, interactions: [] }
    const r = validateSpineCoverage(spine, [], {})
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/email-notification-toggle-state:enabled/)
    expect(r.failures.join(' ')).toMatch(/email-notification-toggle-state:disabled/)
    expect(r.failures.join(' ')).not.toMatch(/\[object Object\]/)
  })

  it('validateSpineCoverage: a scenario that Iterates the value string proves a rich-object value row', () => {
    const spine = { dimensions: richDimensions, interactions: [] }
    const scenarios = [{ title: 'Toggle email notification', steps: [{ action: 'toggle', expected: 'ok' }], matrix: [], iterates: [{ dimension: 'email-notification-toggle-state', values: ['enabled', 'disabled'] }] }]
    const mapping = { 'email-notification-toggle-state:enabled': 'Toggle email notification', 'email-notification-toggle-state:disabled': 'Toggle email notification' }
    expect(validateSpineCoverage(spine, scenarios, mapping).ok).toBe(true)
  })

  it('augmentSpineMappingFromDraft: derives a mapping entry for a rich-object dimension value (id and title, not [object Object])', () => {
    const spine = { dimensions: richDimensions, interactions: [] }
    const scenarios = [{ title: 'Toggle email notification', steps: [], matrix: [], iterates: [{ dimension: 'email-notification-toggle-state', values: ['enabled'] }] }]
    const augmented = augmentSpineMappingFromDraft(spine, scenarios, {})
    expect(augmented['email-notification-toggle-state:enabled']).toBe('Toggle email notification')
  })

  // Ship-review finding: pre-fix, a rich-object platform-leg value could never
  // equal a string in `surfaceTokens` (a raw object is never `.has()`-found in
  // a Set of strings), so the Applies-to fast path (line ~135) was dead for
  // Task 4B platform-leg values regardless of whether the scenario actually
  // applied to that surface. Post-fix the unwrapped string can match, making
  // this branch newly reachable — pin both the positive and negative case.
  it('platform-leg Applies-to fast path: a rich-object value matching a scenario surface is covered without further proof', () => {
    const spine = {
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }],
      dimensions: [{ id: 'platform-leg', values: [{ value: 'Library-Report', role: 'representative' }] }],
      interactions: [],
    }
    const scenarios = [{ title: 'x', steps: [], matrix: [{ surface: 'Library-Report', mode: 'authoring' }], iterates: [] }]
    const r = validateSpineCoverage(spine, scenarios, {})
    expect(r.failures).toEqual([])
  })

  it('platform-leg Applies-to fast path: a rich-object value NOT matching any scenario surface still fails (fast path is not vacuous)', () => {
    const spine = {
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }, { token: 'BI-Web-Report', modes: ['consumption'] }],
      dimensions: [{ id: 'platform-leg', values: [{ value: 'BI-Web-Report', role: 'representative' }] }],
      interactions: [],
    }
    const scenarios = [{ title: 'x', steps: [], matrix: [{ surface: 'Library-Report', mode: 'authoring' }], iterates: [] }]
    const r = validateSpineCoverage(spine, scenarios, {})
    expect(r.failures.some((f) => f.includes('platform-leg:BI-Web-Report'))).toBe(true)
  })

  it('validateSpineCoverage reports malformed entries distinctly instead of an ambiguous dimension-colon row', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: [{ value: 500 }] }], interactions: [] }
    const result = validateSpineCoverage(spine, [], {})
    expect(result).toEqual({
      ok: false,
      failures: ['malformed spine value: dimension "metric-data-type" value at index 0 must be a string or an object with a string "value" property'],
    })
  })
})
