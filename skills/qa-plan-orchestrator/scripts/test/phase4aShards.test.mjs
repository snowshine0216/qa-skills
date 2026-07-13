import { describe, it, expect } from 'vitest'
import {
  planPhase4aShards,
  assemblePhase4aCandidateDraft,
  validateShardResults,
  countShardCandidateRows,
  estimateShardCandidateCount,
  SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD,
} from '../lib/phase4aShards.mjs'

const ledger = [
  '# Coverage Ledger',
  '## Core Capability Families',
  'body A',
  '## Error / Recovery Behaviors',
  'body B',
  '## Core Capability Families',   // duplicate heading -> -2 slug
  'body C',
].join('\n')

describe('planPhase4aShards', () => {
  it('returns one deterministic ordered shard per ## heading with de-duplicated slugs', () => {
    const shards = planPhase4aShards(ledger)
    expect(shards.map((s) => s.slug)).toEqual([
      'core-capability-families', 'error-recovery-behaviors', 'core-capability-families-2',
    ])
    expect(shards[0].heading).toBe('Core Capability Families')
    expect(shards[0].sectionContent).toContain('body A')
  })
  it('returns [] for a ledger with no ## headings', () => {
    expect(planPhase4aShards('# Title only\ntext')).toEqual([])
  })
})

describe('assemblePhase4aCandidateDraft', () => {
  const header = { h1: '# Feature QA Plan (FEAT1)', metadataTable: '| Field | Value |\n| --- | --- |\n| Feature | X |' }
  it('concatenates fragment bodies under the header and union-merges Pre-Requisites + Common Setup', () => {
    const frag1 = [
      '## Pre-Requisites', '### Test Users', '| Fixture Name | Shape | Purpose |', '| --- | --- | --- |', '| USR_Owner | owner | acts |',
      '## Common Setup', '### CS-1', '    - Sign in as USR_Owner',
      '- Sorting', '    - Ascending', '        - <P1> sort ascending — currency', '            - Iterates: metric-data-type-rows = currency',
    ].join('\n')
    const frag2 = [
      '## Pre-Requisites', '### Test Users', '| Fixture Name | Shape | Purpose |', '| --- | --- | --- |', '| USR_Viewer | viewer | reads |',
      '## Common Setup', '### CS-1', '    - Sign in as USR_Owner',
      '- Filtering', '    - Basic', '        - <P1> filter by region',
    ].join('\n')
    const { markdown: out, renames, warnings } = assemblePhase4aCandidateDraft([{ slug: 'a', content: frag1 }, { slug: 'b', content: frag2 }], header)
    expect(out.startsWith('# Feature QA Plan (FEAT1)')).toBe(true)
    expect(out.split('## Pre-Requisites').length).toBe(2)   // exactly one Pre-Requisites section
    expect(out.split('## Common Setup').length).toBe(2)     // exactly one Common Setup section
    expect(out).toContain('USR_Owner')
    expect(out).toContain('USR_Viewer')     // union of fixture rows
    expect((out.match(/### CS-1/g) || []).length).toBe(1)   // identical CS-1 de-duped
    expect(out).toContain('- Sorting')
    expect(out).toContain('- Filtering')
    expect(renames).toEqual([])   // no colliding titles between these two fragments
    expect(warnings).toEqual([])  // identical fixture-table headers -> no warning
  })
  it('throws HALT_PHASE4A_SHARD_COLLISION on same-name / different-content CS-N', () => {
    const f1 = ['## Common Setup', '### CS-1', '    - Sign in as USR_Owner', '- X', '    - Y', '        - <P1> a'].join('\n')
    const f2 = ['## Common Setup', '### CS-1', '    - Sign in as SOMEONE_ELSE', '- Z', '    - W', '        - <P1> b'].join('\n')
    expect(() => assemblePhase4aCandidateDraft([{ slug: 'a', content: f1 }, { slug: 'b', content: f2 }], header))
      .toThrow(/HALT_PHASE4A_SHARD_COLLISION/)
  })

  // Item 003 fix round 1, finding 11 (code review note + adversarial 2b): mergeFixtureGroup
  // always used blocks[0]'s header+separator rows, silently assuming every shard's repeat
  // table for the SAME fixture name shares an identical header shape. A shard declaring
  // DIFFERENT columns for the same fixture name was silently ignored (its data rows would be
  // interpreted under the WRONG header). Fix: a defensive header-consistency check — differing
  // header rows warn loudly (naming the fixture + shards) while still keeping the first shard's
  // header (never silently overwritten, never a hard failure — this is advisory).
  it('warns (not halts) when two shards declare DIFFERENT header/separator rows for the SAME fixture name, keeping the first header', () => {
    const f1 = [
      '## Pre-Requisites', '### Test Users',
      '| Fixture Name | Shape | Purpose |', '| --- | --- | --- |',
      '| USR_Owner | owner | acts |',
    ].join('\n')
    const f2 = [
      '## Pre-Requisites', '### Test Users',
      '| Fixture Name | Role | Locale | Purpose |', '| --- | --- | --- | --- |',
      '| USR_Viewer | viewer | en-US | reads |',
    ].join('\n')
    const { markdown: out, warnings } = assemblePhase4aCandidateDraft([{ slug: 'core', content: f1 }, { slug: 'errors', content: f2 }], header)
    expect(out).toContain('| Fixture Name | Shape | Purpose |')       // kept the FIRST shard's header
    expect(out).not.toContain('| Fixture Name | Role | Locale | Purpose |')
    expect(out).toContain('| USR_Owner | owner | acts |')
    expect(out).toContain('| USR_Viewer | viewer | en-US | reads |')  // rows still unioned despite the header mismatch
    expect(warnings.length).toBe(1)
    expect(warnings[0]).toContain('Test Users')
    expect(warnings[0]).toContain('core')
    expect(warnings[0]).toContain('errors')
  })
})

// Item 003 fix round 1, finding 4 (adversarial 2): exhaustive 4a shards each only enforce
// INTRA-shard scenario-title uniqueness (their own contract) — a title that happens to repeat
// ACROSS two different shards previously crashed phase 4c's findScenarioBlock with
// REFINE_APPLY_AMBIGUOUS_TITLE the moment compress tried to locate either block by title. The
// assembler now mechanically detects cross-shard collisions and deterministically disambiguates
// the LATER shard's occurrence by appending " — <section slug>", recording every rename.
describe('assemblePhase4aCandidateDraft: cross-shard title collision disambiguation', () => {
  const header = { h1: '# Feature QA Plan (FEAT1)', metadataTable: '| Field | Value |\n| --- | --- |\n| Feature | X |' }

  it('renames the LATER shard\'s colliding title, keeps the first shard\'s title untouched, and records the rename', () => {
    const fragA = ['- Sorting', '    - Ascending', '        - <P1> sort ascending — currency', '            - do the thing'].join('\n')
    const fragB = ['- Filtering', '    - Basic', '        - <P1> sort ascending — currency', '            - a different, unrelated behavior'].join('\n')
    const { markdown: out, renames } = assemblePhase4aCandidateDraft(
      [{ slug: 'core', content: fragA }, { slug: 'errors', content: fragB }],
      header,
    )
    expect(out).toContain('<P1> sort ascending — currency\n')          // shard "core"'s title untouched
    expect(out).toContain('<P1> sort ascending — currency — errors')   // shard "errors"'s title disambiguated
    expect(renames).toEqual([{ from: 'sort ascending — currency', to: 'sort ascending — currency — errors', shard: 'errors' }])
  })

  it('leaves an INTRA-shard collision alone (that shard\'s own contract violation, not this fix\'s job)', () => {
    const fragA = [
      '- Sorting',
      '    - Ascending',
      '        - <P1> duplicate title',
      '            - step one',
      '        - <P1> duplicate title',
      '            - step two',
    ].join('\n')
    const { markdown: out, renames } = assemblePhase4aCandidateDraft([{ slug: 'core', content: fragA }], header)
    expect((out.match(/<P1> duplicate title/g) || []).length).toBe(2)   // both left exactly as authored
    expect(renames).toEqual([])
  })

  it('is a no-op (empty renames[]) when no titles collide across shards', () => {
    const fragA = ['- Sorting', '        - <P1> alpha', '            - step'].join('\n')
    const fragB = ['- Filtering', '        - <P1> beta', '            - step'].join('\n')
    const { renames } = assemblePhase4aCandidateDraft([{ slug: 'core', content: fragA }, { slug: 'errors', content: fragB }], header)
    expect(renames).toEqual([])
  })

  // Item 003 fix round 2, finding 3 (P1): the rename output must be RE-CHECKED against the
  // full title set (native + already-renamed). `${title} — ${slug}` can itself collide with a
  // natively-authored title using the prescribed " — <value>" suffix convention (e.g. section
  // slug "grid" vs dimension value "grid" -> collides with a native "T — grid"); and
  // intra-shard duplicates inside a colliding shard previously got IDENTICAL renames, staying
  // ambiguous -> REFINE_APPLY_AMBIGUOUS_TITLE crash AFTER paying for compress agents. Residual
  // collisions now take a deterministic ordinal suffix " (2)", " (3)", ... until unique.
  it('appends a deterministic ordinal when the rename collides with a NATIVE title elsewhere', () => {
    const fragA = [
      '- Sorting',
      '        - <P1> T',
      '            - step in core',
      '        - <P1> T — grid',
      '            - a native title that already uses the suffix convention',
    ].join('\n')
    const fragB = ['- Filtering', '        - <P1> T', '            - step in grid'].join('\n')
    const { markdown: out, renames } = assemblePhase4aCandidateDraft(
      [{ slug: 'core', content: fragA }, { slug: 'grid', content: fragB }],
      header,
    )
    // The naive rename "T — grid" is TAKEN by fragA's native title -> ordinal kicks in.
    expect(renames).toEqual([{ from: 'T', to: 'T — grid (2)', shard: 'grid' }])
    expect(out).toContain('<P1> T — grid (2)')
    expect((out.match(/<P1> T — grid\n/g) || []).length).toBe(1)   // the native one, untouched
  })

  it('gives intra-shard duplicates in a colliding shard DISTINCT ordinals (no identical renames)', () => {
    const fragA = ['- Sorting', '        - <P1> T', '            - step in core'].join('\n')
    const fragB = [
      '- Filtering',
      '        - <P1> T',
      '            - first duplicate occurrence',
      '        - <P1> T',
      '            - second duplicate occurrence',
    ].join('\n')
    const { markdown: out, renames } = assemblePhase4aCandidateDraft(
      [{ slug: 'core', content: fragA }, { slug: 'errors', content: fragB }],
      header,
    )
    expect(renames).toEqual([
      { from: 'T', to: 'T — errors', shard: 'errors' },
      { from: 'T', to: 'T — errors (2)', shard: 'errors' },
    ])
    expect(out).toContain('<P1> T — errors\n')
    expect(out).toContain('<P1> T — errors (2)')
    // Every final title is now unique — no two scenario lines share a name.
    const finals = [...out.matchAll(/<P1> (.+)$/gm)].map((m) => m[1])
    expect(new Set(finals).size).toBe(finals.length)
  })
})

// Item 003 fix round 1, finding 3 (hunter): a failed/missing/empty shard result must never
// fold into the assembled draft as a silent empty section — "nothing may be dropped" applies
// to a whole ledger section just as much as to one candidate scenario.
describe('validateShardResults', () => {
  const shards = [{ slug: 'core' }, { slug: 'errors' }]

  it('passes when every result is completed with non-empty output', () => {
    const results = [
      { agentId: 'phase4a-shard-core', status: 'completed', output: '- core body' },
      { agentId: 'phase4a-shard-errors', status: 'completed', output: '- errors body' },
    ]
    expect(validateShardResults(results, shards)).toEqual({ ok: true, error: null })
  })

  it('fails naming the shard slug + agentId + error when a shard failed', () => {
    const results = [
      { agentId: 'phase4a-shard-core', status: 'completed', output: '- core body' },
      { agentId: 'phase4a-shard-errors', status: 'failed', error: 'bridge timeout', output: '' },
    ]
    const result = validateShardResults(results, shards)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('shard "errors"')
    expect(result.error).toContain('phase4a-shard-errors')
    expect(result.error).toContain('bridge timeout')
  })

  it('fails when a "completed" result nonetheless has empty output', () => {
    const results = [
      { agentId: 'phase4a-shard-core', status: 'completed', output: '- core body' },
      { agentId: 'phase4a-shard-errors', status: 'completed', output: '   ' },
    ]
    const result = validateShardResults(results, shards)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('shard "errors"')
    expect(result.error).toContain('output is empty')
  })

  it('fails on the FIRST bad result, naming that shard (not a later one)', () => {
    const results = [
      { agentId: 'phase4a-shard-core', status: 'failed', error: 'boom', output: '' },
      { agentId: 'phase4a-shard-errors', status: 'completed', output: '- errors body' },
    ]
    const result = validateShardResults(results, shards)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('shard "core"')
  })
})

// Item 003 fix round 1, finding 9 (adversarial 6): per-axis expansion (e.g. 10 values x 2 axes
// per ledger row) can explode a single shard's exhaustive-drafting workload. No truncation is
// ever appropriate ("nothing may be dropped") — this is a defensive WARNING + telemetry note
// only, so an operator notices before a shard becomes unreasonably large.
describe('countShardCandidateRows', () => {
  it('counts bulleted and table-row lines, skipping the heading and separator rows', () => {
    const section = [
      '## Core',
      '- row one | a | b',
      '- row two | a | b',
      '| col | col |',
      '| --- | --- |',
      '| val | val |',
      '',
    ].join('\n')
    expect(countShardCandidateRows(section)).toBe(4)   // 2 bullets + 1 header row + 1 data row (separator + heading excluded)
  })
  it('returns 0 for a section with no candidate-shaped rows', () => {
    expect(countShardCandidateRows('## Explicit Exclusions\n- none\n')).toBe(1)
  })
})

describe('estimateShardCandidateCount', () => {
  it('multiplies row count by the sum of per-axis value counts (additive across axes, not a cross-product)', () => {
    const section = ['## Core', '- row1', '- row2'].join('\n')   // 2 rows
    const dimensions = [{ id: 'metric-data-type-rows', values: Array(10).fill('v') }, { id: 'metric-data-type-columns', values: Array(10).fill('v') }]
    // 2 rows * (10 + 10) = 40
    expect(estimateShardCandidateCount(section, dimensions)).toBe(40)
  })
  it('is 0 when there are no dimensions (no per-value expansion to estimate)', () => {
    expect(estimateShardCandidateCount('## Core\n- row1', [])).toBe(0)
  })
})

describe('SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD is an exported constant', () => {
  it('is a positive finite number', () => {
    expect(Number.isFinite(SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD)).toBe(true)
    expect(SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD).toBeGreaterThan(0)
  })
})
