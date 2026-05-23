// skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs
import { describe, it, expect } from 'vitest'
import { applyGapFindings } from '../lib/phase2Transformer.mjs'

const NOW = '2026-05-21T00:00:00.000Z'

const newFinding = (id) => ({
  verdict: 'new',
  pattern_id: id,
  defect_keys: ['D-1'],
  plan_section_extended: 'Regression / Known Risks',
  generalizability_argument: 'applies broadly',
  if_new: {
    frontmatter: { pattern_id: id, title: 'T', tier: 'universal' },
    body: '## Why\n\nbody\n',
  },
  if_reinforce_additive: null,
  if_reinforce_mutating: null,
})

const additiveFinding = (id) => ({
  verdict: 'reinforce_additive',
  pattern_id: id,
  defect_keys: ['D-2'],
  plan_section_extended: 'Regression / Known Risks',
  generalizability_argument: 'g',
  if_new: null,
  if_reinforce_additive: {
    source_evidence_block: { feature: 'X-2', plan_file: 'p', defect_keys: ['D-2'], gap_observation: 'obs' },
  },
  if_reinforce_mutating: null,
})

const mutatingFinding = (newId, oldId) => ({
  verdict: 'reinforce_mutating',
  pattern_id: newId,
  defect_keys: ['D-3'],
  plan_section_extended: 'Regression / Known Risks',
  generalizability_argument: 'g',
  if_new: null,
  if_reinforce_additive: null,
  if_reinforce_mutating: {
    superseded_article_path: 'knowledge/cross_functional/' + oldId + '.md',
    full_frontmatter_and_body: {
      frontmatter: { pattern_id: newId, supersedes: [oldId], title: 'T2' },
      body: '## Why\n\nbody2\n',
    },
  },
})

const findings = (gaps_found, non_gaps = []) => ({
  feature_key: 'X-1',
  gaps_found,
  non_gaps,
})

describe('phase2Transformer (AC-P2-1..9)', () => {
  it('AC-P2-2 verdict:new with no pre-existing → write_new entry', () => {
    const out = applyGapFindings(
      findings([newFinding('xf_new_a')]),
      { patternIds: [], statuses: {} },
      NOW, 'rid1'
    )
    expect(out.writes).toHaveLength(1)
    expect(out.writes[0].kind).toBe('write_new')
    expect(out.writes[0].refuseReason).toBe(null)
    expect(out.writes[0].path).toMatch(/xf_new_a\.md$/)
    expect(out.writes[0].content).toMatch(/type: cross_functional/)
    expect(out.writes[0].content).toMatch(/status: draft/)
    expect(out.writes[0].content).toMatch(/created_by: qa-plan-gap-miner/)
    expect(out.writes[0].content).toMatch(/version: 1/)
    expect(out.writes[0].content).toContain(NOW)
  })

  it('AC-P2-3 refuse-overwrite: verdict:new but pattern exists → refuseReason populated', () => {
    const out = applyGapFindings(
      findings([newFinding('xf_existing')]),
      { patternIds: ['xf_existing'], statuses: { xf_existing: 'published' } },
      NOW, 'rid1'
    )
    expect(out.writes[0].content).toBe(null)
    expect(out.writes[0].refuseReason).toMatch(/already exists/)
  })

  it('AC-P2-4 reinforce_additive with published pattern → append_source_evidence', () => {
    const out = applyGapFindings(
      findings([additiveFinding('xf_existing')]),
      { patternIds: ['xf_existing'], statuses: { xf_existing: 'published' } },
      NOW, 'rid1'
    )
    expect(out.appends).toHaveLength(1)
    expect(out.appends[0].kind).toBe('append_source_evidence')
    expect(out.appends[0].path).toMatch(/xf_existing\.md$/)
    expect(out.appends[0].sourceEvidenceEntry.feature).toBe('X-2')
    expect(out.appends[0].refuseReason).toBe(null)
  })

  it('AC-P2-5 reinforce_mutating with published pattern → write_new with supersedes', () => {
    const out = applyGapFindings(
      findings([mutatingFinding('xf_new_v', 'xf_old')]),
      { patternIds: ['xf_old'], statuses: { xf_old: 'published' } },
      NOW, 'rid1'
    )
    expect(out.writes).toHaveLength(1)
    expect(out.writes[0].path).toMatch(/xf_new_v\.md$/)
    expect(out.writes[0].content).toMatch(/supersedes: \[xf_old\]/)
    expect(out.writes[0].content).toMatch(/status: draft/)
    expect(out.appends).toHaveLength(0)
  })

  it('AC-P2-4 reinforce_additive for nonexistent pattern_id → refused (L-1 guard)', () => {
    // Subagent halluccinates reinforce_additive for a pattern_id not in existing inventory.
    // Transformer must refuse with a documented reason (not silently skip).
    const out = applyGapFindings(
      findings([additiveFinding('xf_nonexistent')]),
      { patternIds: [], statuses: {} }, // xf_nonexistent is NOT in the inventory
      NOW, 'rid1'
    )
    expect(out.appends).toHaveLength(1)
    expect(out.appends[0].kind).toBe('append_source_evidence')
    expect(out.appends[0].sourceEvidenceEntry).toBe(null)
    expect(out.appends[0].refuseReason).toMatch(/nonexistent/)
    expect(out.appends[0].refuseReason).toMatch(/xf_nonexistent/)
  })

  it('AC-P2-6 deprecated-chain refusal: additive against deprecated → refuseReason', () => {
    const out = applyGapFindings(
      findings([additiveFinding('xf_dep')]),
      { patternIds: ['xf_dep'], statuses: { xf_dep: 'deprecated' } },
      NOW, 'rid1'
    )
    expect(out.appends[0].refuseReason).toMatch(/deprecated/)
    expect(out.appends[0].sourceEvidenceEntry).toBe(null)
  })

  it('AC-P2-6 deprecated-chain refusal: mutating against deprecated → refuseReason', () => {
    const out = applyGapFindings(
      findings([mutatingFinding('xf_new_v', 'xf_dep')]),
      { patternIds: ['xf_dep'], statuses: { xf_dep: 'deprecated' } },
      NOW, 'rid1'
    )
    expect(out.writes[0].refuseReason).toMatch(/deprecated/)
    expect(out.writes[0].content).toBe(null)
  })

  it('AC-P2-8 schema violation: missing non_gaps → errors[] populated, no writes', () => {
    const bad = { feature_key: 'X-1', gaps_found: [] } // no non_gaps
    const out = applyGapFindings(bad, { patternIds: [], statuses: {} }, NOW, 'rid1')
    expect(out.errors.length).toBeGreaterThan(0)
    expect(out.errors[0]).toMatch(/non_gaps/)
    expect(out.writes).toEqual([])
    expect(out.appends).toEqual([])
  })

  it('AC-X-7 immutability: does not mutate findings or existing', () => {
    const f = findings([newFinding('xf_a')])
    const e = { patternIds: [], statuses: {} }
    const fSnap = JSON.stringify(f)
    const eSnap = JSON.stringify(e)
    applyGapFindings(f, e, NOW, 'rid1')
    expect(JSON.stringify(f)).toBe(fSnap)
    expect(JSON.stringify(e)).toBe(eSnap)
  })
})

describe('summary emission (AC-P2-7)', () => {
  it('AC-P2-7 summary lists emitted articles + non_gaps + (no dissent data found) when xf_audit_feedback.jsonl absent', async () => {
    // Build a real synthetic plan and call the summary builder
    const { buildSummary } = await import('../lib/summaryBuilder.mjs')
    const plan = {
      writes: [{ kind: 'write_new', path: '/r/knowledge/cross_functional/xf_a.md', content: 'X', refuseReason: null, defectKeys: ['D-1'], patternId: 'xf_a' }],
      appends: [],
      errors: [],
    }
    const md = buildSummary({
      issueKey: 'X-1',
      plan,
      nonGaps: [{ defect_key: 'D-9', reason: 'covered inline' }],
      dissentAggregate: [],
    })
    expect(md).toMatch(/# Gap-miner summary for X-1/)
    expect(md).toMatch(/## Emitted articles \(new\)/)
    expect(md).toMatch(/xf_a/)
    expect(md).toMatch(/## Non-gaps/)
    expect(md).toMatch(/D-9/)
    expect(md).toMatch(/_\(no dissent data found\)_/)
  })

  it('AC-E-5: emits Skipped (unparseable frontmatter) section — empty case prints _(none)_', async () => {
    const { buildSummary } = await import('../lib/summaryBuilder.mjs')
    const md = buildSummary({
      issueKey: 'X-1',
      plan: { writes: [], appends: [], errors: [] },
      nonGaps: [],
      dissentAggregate: [],
      skippedUnparseable: [],
    })
    expect(md).toMatch(/## Skipped \(unparseable frontmatter\)/)
    // Empty case: section heading present, body says _(none)_
    const idx = md.indexOf('## Skipped (unparseable frontmatter)')
    const after = md.slice(idx, idx + 200)
    expect(after).toMatch(/_\(none\)_/)
  })
})
