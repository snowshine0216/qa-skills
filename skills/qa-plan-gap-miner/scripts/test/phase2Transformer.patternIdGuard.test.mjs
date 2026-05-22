// Path-traversal guard: pattern_id from LLM output flows into a filesystem path.
// Without validation, a hostile pattern_id like "../../etc/foo" escapes the
// knowledge/cross_functional/ tree. We require pattern_id to match
// /^xf_[a-z0-9_]+$/ and produce a refuseReason otherwise — no write attempt.
//
// Mirror invariant: xfAuditTransformer.mjs already enforces this on its side
// (skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs:25-26).
import { describe, it, expect } from 'vitest'
import { applyGapFindings } from '../lib/phase2Transformer.mjs'

const NOW = '2026-05-21T00:00:00.000Z'
const EXISTING = { patternIds: [], statuses: {} }

const newFinding = (id) => ({
  verdict: 'new',
  pattern_id: id,
  defect_keys: ['D-1'],
  plan_section_extended: 'Regression / Known Risks',
  generalizability_argument: 'g',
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

const findings = (gaps_found) => ({ feature_key: 'X-1', gaps_found, non_gaps: [] })

const HOSTILE_IDS = [
  '../../etc/passwd',
  '/etc/passwd',
  'xf_ok/../escape',
  'xf with space',
  'xf-dashes',
  'XF_UPPER',
  '',
]

describe('phase2Transformer pattern_id guard (security: path traversal)', () => {
  for (const hostile of HOSTILE_IDS) {
    it(`refuses verdict:new with hostile pattern_id ${JSON.stringify(hostile)}`, () => {
      const out = applyGapFindings(findings([newFinding(hostile)]), EXISTING, NOW, 'run')
      expect(out.errors).toEqual([])
      expect(out.writes).toHaveLength(1)
      expect(out.writes[0].refuseReason).toMatch(/pattern_id .* must match \/\^xf_\[a-z0-9_\]\+\$\//)
      expect(out.writes[0].content).toBeNull()
    })

    it(`refuses verdict:reinforce_additive with hostile pattern_id ${JSON.stringify(hostile)}`, () => {
      const out = applyGapFindings(findings([additiveFinding(hostile)]), EXISTING, NOW, 'run')
      expect(out.errors).toEqual([])
      expect(out.appends).toHaveLength(1)
      expect(out.appends[0].refuseReason).toMatch(/pattern_id .* must match \/\^xf_\[a-z0-9_\]\+\$\//)
      expect(out.appends[0].sourceEvidenceEntry).toBeNull()
    })

    it(`refuses verdict:reinforce_mutating with hostile pattern_id ${JSON.stringify(hostile)}`, () => {
      const out = applyGapFindings(findings([mutatingFinding(hostile, 'xf_old')]), EXISTING, NOW, 'run')
      expect(out.errors).toEqual([])
      expect(out.writes).toHaveLength(1)
      expect(out.writes[0].refuseReason).toMatch(/pattern_id .* must match \/\^xf_\[a-z0-9_\]\+\$\//)
      expect(out.writes[0].content).toBeNull()
    })
  }

  it('accepts canonical pattern_id xf_some_snake_case_slug', () => {
    const out = applyGapFindings(findings([newFinding('xf_some_snake_case_slug')]), EXISTING, NOW, 'run')
    expect(out.writes[0].refuseReason).toBeNull()
    expect(out.writes[0].content).toBeTruthy()
  })
})
