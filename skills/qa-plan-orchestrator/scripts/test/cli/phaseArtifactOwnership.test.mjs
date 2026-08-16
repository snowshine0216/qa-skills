import { describe, expect, it } from 'vitest'
import { classifyQpoArtifact } from '../../lib/cli/phaseArtifactOwnership.mjs'

const expected = (owner, role = 'material', direction = 'out') => ({
  owner,
  role,
  direction,
  source: 'producer_contract',
})

const cases = [
  ['.staging/objects-to-create/classifier-output.json.dispatch-receipt.json', expected('phase7', 'diagnostic')],
  ['context/collapse_evidence_advisories.md', expected('phase5a', 'supporting')],
  ['context/developer_smoke_test_BCIN-8194.md', expected('phase7', 'supporting')],
  ['context/final_plan_summary_BCIN-8194.md', expected('phase7', 'supporting')],
  ['context/finalization_record_BCIN-8194.md', expected('phase7', 'supporting')],
  ['context/gesture_lint_BCIN-8194.md', expected('phase5a', 'diagnostic')],
  ['context/phase5a_round_feedback.md', expected('phase5a', 'diagnostic')],
  ['context/risk_traceability_BCIN-8194.json', expected('phase6')],
  ['context/sibling_plans_BCIN-8194/_fetch.json', expected('phase0', 'supporting')],
  ['context/validator_feedback_phase5a_BCIN-8194.md', expected('phase5a', 'diagnostic')],
  ['coverage_preservation_audit_phase6_r1.json', expected('phase6', 'diagnostic')],
  ['coverage_preservation_audit_phase6_r2.json', expected('phase6', 'diagnostic')],
  ['seeds/phase5a_review_r1.md', expected('phase5a', 'supporting')],
  ['seeds/phase5a_review_r1.json', expected('phase5a', 'supporting')],
  ['halt_phase5a.md', expected('phase5a', 'diagnostic')],
  ['halt_phase7.md', expected('phase7', 'diagnostic')],
  ['improvement_suggestions.md', expected('phase7')],
  ['objects_classifier_output.md', expected('phase7')],
  ['phase4a_subcategory_breakdown.json', expected('phase4a', 'supporting')],
  ['qa_execution_contract.json', expected('phase7')],
  ['qa_plan_final.xmind', expected('phase7')],
  ['qa_plan_final.xmindmark', expected('phase7')],
  ['qa_plan_final_20260804_170809Z.md', expected('phase7')],
  ['qa_plan_final_20260804_170809Z.xmind', expected('phase7')],
  ['qa_plan_final_20260804_170809Z.xmindmark', expected('phase7')],
  ['refine_evidence_manifest.json', expected('phase7', 'supporting')],
  ['suggestion_manifest.json', expected('phase7', 'supporting')],
]

const framePaths = [
  'context/figma_frames/Screenshot 2026-07-17 at 10.02.26.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.02.30.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.02.34.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.02.42.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.02.45.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.02.49.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.02.58.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.03.02.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.03.10.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.03.16.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.03.20.png',
  'context/figma_frames/Screenshot 2026-07-17 at 10.03.24.png',
]

const phaseLogs = [
  'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4_5',
  'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7',
].flatMap((phase) => phase === 'phase5a'
  ? [1, 2, 3].map((round) => [`logs/${phase}-r${round}.log`, expected(phase, 'diagnostic')])
  : [[`logs/${phase}-r1.log`, expected(phase, 'diagnostic')]])

const validations = ['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6']
  .map((phase) => [`eval/${phase}_post_validation.json`, expected(phase, 'diagnostic')])

const receipts = ['confluence', 'figma', 'github', 'jira']
  .map((source) => [`phase1_${source}_output.md.dispatch-receipt.json`, expected('phase1', 'diagnostic')])

const runSystem = ['cost_events.jsonl', 'cost_report.json', 'cost_report.md', 'run_report.json', 'trace.jsonl']
  .map((path) => [path, expected(null, 'run_system', null)])

const archivedInventory = [
  ...cases,
  ...framePaths.map((path) => [path, expected('phase0', 'material', 'in')]),
  ...validations,
  ...phaseLogs,
  ...receipts,
  ...runSystem,
]

const metadataFor = (path) => path.includes('risk_traceability_') ? { phase: 'phase6' } : null

describe('classifyQpoArtifact', () => {
  it.each(archivedInventory)('attributes archived artifact %s to its producer', (relPath, shape) => {
    expect(classifyQpoArtifact({ relPath, metadata: metadataFor(relPath) })).toMatchObject(shape)
  })

  it('classifies all 68 formerly undeclared BCIN-8194 paths', () => {
    expect(archivedInventory).toHaveLength(68)
    expect(archivedInventory.filter(([relPath]) => !classifyQpoArtifact({
      relPath,
      metadata: metadataFor(relPath),
    }))).toEqual([])
  })

  it('uses persisted risk-traceability phase metadata instead of its filename', () => {
    expect(classifyQpoArtifact({
      relPath: 'context/risk_traceability_BCIN-8194.json',
      metadata: { phase: 'phase5a' },
    })).toEqual({
      owner: 'phase5a',
      role: 'material',
      direction: 'out',
      source: 'producer_contract',
      reason: 'risk traceability artifact persisted phase=phase5a',
    })
  })

  it.each(['phase60', 'evilphase6suffix', 'phase6/../../pwn'])(
    'rejects malformed persisted phase metadata %s',
    (phase) => expect(classifyQpoArtifact({
      relPath: 'context/risk_traceability_BCIN-8194.json',
      metadata: { phase },
    })).toBeNull(),
  )

  it('returns mutation-isolated classifications', () => {
    const first = classifyQpoArtifact({ relPath: 'qa_execution_contract.json' })
    first.owner = 'phase0'
    expect(classifyQpoArtifact({ relPath: 'qa_execution_contract.json' }).owner).toBe('phase7')
  })

  it('preserves phase5a attempt numbers without treating phase6 internal rounds as attempts', () => {
    expect(classifyQpoArtifact({ relPath: 'logs/phase5a-r2.log' })).toMatchObject({ attempt: 2 })
    expect(classifyQpoArtifact({ relPath: 'coverage_preservation_audit_phase5a_r1.json' })).toMatchObject({ attempt: 1 })
    expect(classifyQpoArtifact({ relPath: 'seeds/phase5a_review_r2.md' })).toMatchObject({ attempt: 2 })
    expect(classifyQpoArtifact({ relPath: 'seeds/phase5a_review_r3.json' })).toMatchObject({ attempt: 3 })
    expect(classifyQpoArtifact({ relPath: 'coverage_preservation_audit_phase6_r2.json' })).not.toHaveProperty('attempt')
  })

  it('keeps phase5a seed paths outside context-audit inputs', () => {
    const md = classifyQpoArtifact({ relPath: 'seeds/phase5a_review_r1.md' })
    const json = classifyQpoArtifact({ relPath: 'seeds/phase5a_review_r1.json' })
    expect(md).toMatchObject({ owner: 'phase5a', role: 'supporting', direction: 'out' })
    expect(json).toMatchObject({ owner: 'phase5a', role: 'supporting', direction: 'out' })
    expect(md.reason).toMatch(/review seed/i)
    expect('seeds/phase5a_review_r1.md'.startsWith('context/')).toBe(false)
    expect(classifyQpoArtifact({ relPath: 'context/seeds/phase5a_review_r1.md' })).toBeNull()
  })

  it.each(['../trace.jsonl', '/tmp/trace.jsonl', 'context/../../trace.jsonl', 'unknown.bin'])(
    'does not classify unsafe or unknown path %s',
    (relPath) => expect(classifyQpoArtifact({ relPath })).toBeNull(),
  )

  it.each([
    ['context/wiki_article_BCIN-8194.md', expected('phase7')],
    ['.staging/wiki/qa-plan-orchestrator/BCIN-8194/llm_compile_output.md', expected('phase7', 'diagnostic')],
  ])('attributes wiki artifact %s to phase7', (relPath, shape) => {
    expect(classifyQpoArtifact({ relPath })).toMatchObject(shape)
  })

  it.each([
    ['context/recovery/pre-capability-adoption-spine/coverage_spine.json', expected('phase2_5', 'diagnostic')],
    ['context/recovery/pre-capability-adoption-spine/coverage_spine.json.dispatch-receipt.json', expected('phase2_5', 'diagnostic')],
    ['context/recovery/stale-capability-reference-Developer/capability_fetch_manifest_BCIN-9122.json', expected('phase2_5', 'supporting')],
    ['context/recovery/stale-capability-reference-CILI-unquoted/capability_confl_select_BCIN-9122.txt', expected('phase2_5', 'supporting')],
  ])('attributes recovery-family artifact %s to phase2_5', (relPath, shape) => {
    expect(classifyQpoArtifact({ relPath })).toMatchObject(shape)
  })
})
