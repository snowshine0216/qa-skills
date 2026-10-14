// The registry is where the dashboard's two skill-specific facts live, and it is
// where the empty-ledger bug came from: `qa-browser-test` had no entry, so it
// reserved no phases, and nothing reserved is nothing to violate — a run rendered
// `0 phases` and `pass, 0 violations`, which reads exactly like a clean run.
//
// These tests pin the three properties that make an entry safe to add:
//
//   PIPELINE AND CHANNEL ARE ONE FACT. An entry with a pipeline and the wrong
//   cost-events filename is WORSE than no entry: every reserved row reads
//   `not_run`, so a healthy run renders as a pipeline that never started.
//
//   EVERY RESERVED STAGE HAS A NOTE. viewModel falls back to
//   `label: stage.stage` when a stage has no note, so a partial notes map prints
//   some rows' identity twice and leaves their `not_run` unexplained. Partial is
//   the state worth failing on — an entry either documents its pipeline or does
//   not claim to.
//
//   AN UNKNOWN SKILL STILL ANSWERS. The skill name comes from a filesystem walk.
import { describe, it, expect } from 'vitest'
import { skillProfile } from '../skillRegistry.mjs'
import { COST_EVENTS_FILENAME } from '../../../lib/run-trace/reportIo.mjs'

const REGISTERED = [
  'qa-plan-orchestrator',
  'qa-browser-test',
  'qa-wdio-author',
  'qa-plan-orchestrator-ablation-v4',
  'qa-plan-orchestrator-dynamic-template-v5',
  'qa-plan-orchestrator-static-streamlined-v6',
]

describe('skillProfile', () => {
  it.each(REGISTERED)('%s reserves a non-empty pipeline', (skill) => {
    expect(skillProfile(skill).pipeline.length).toBeGreaterThan(0)
  })

  // Not "has a costEvents": the wrong filename is the failure, and it is silent.
  it.each(REGISTERED)('%s names a cost channel alongside its pipeline', (skill) => {
    expect(skillProfile(skill).costEvents).toMatch(/^[\w.-]+\.jsonl$/)
  })

  it('keeps the two skills on their own cost channels', () => {
    expect(skillProfile('qa-plan-orchestrator').costEvents).toBe(COST_EVENTS_FILENAME)
    expect(skillProfile('qa-browser-test').costEvents).toBe('events.jsonl')
    expect(skillProfile('qa-wdio-author').costEvents).toBe(COST_EVENTS_FILENAME)
    expect(skillProfile('qa-plan-orchestrator-ablation-v4').costEvents).toBe(COST_EVENTS_FILENAME)
    expect(skillProfile('qa-plan-orchestrator-dynamic-template-v5').costEvents).toBe(COST_EVENTS_FILENAME)
    expect(skillProfile('qa-plan-orchestrator-static-streamlined-v6').costEvents).toBe(COST_EVENTS_FILENAME)
  })

  it('registers historical artifact ownership only for qa-plan-orchestrator', () => {
    expect(skillProfile('qa-plan-orchestrator').resolveArtifactOwnership).toBeTypeOf('function')
    expect(skillProfile('qa-browser-test').resolveArtifactOwnership).toBeUndefined()
  })

  it.each(REGISTERED)('%s documents every stage it reserves', (skill) => {
    const { pipeline, phaseNotes } = skillProfile(skill)
    const undocumented = pipeline.filter((entry) => !phaseNotes[entry.gate]).map((entry) => entry.stage)
    expect(undocumented).toEqual([])
  })

  it.each(REGISTERED)('%s gives every note a label and a body', (skill) => {
    for (const [gate, note] of Object.entries(skillProfile(skill).phaseNotes)) {
      expect(note.label, `${skill}/${gate} label`).toMatch(/\S/)
      expect(note.note, `${skill}/${gate} note`).toMatch(/\S/)
    }
  })

  // A label that merely repeats the stage id costs a ledger column and says
  // nothing — and it is what viewModel already falls back to on its own.
  it('gives qa-browser-test labels that are not just its stage ids', () => {
    const { pipeline, phaseNotes } = skillProfile('qa-browser-test')
    for (const entry of pipeline) {
      expect(phaseNotes[entry.gate].label).not.toBe(entry.stage)
    }
  })

  it('gives qa-wdio-author labels that are not just its stage ids', () => {
    const { pipeline, phaseNotes } = skillProfile('qa-wdio-author')
    for (const entry of pipeline) {
      expect(phaseNotes[entry.gate].label).not.toBe(entry.stage)
    }
  })

  it('registers qa-wdio-author pipeline, plain-text notes, and cost_events.jsonl as one fact', () => {
    const profile = skillProfile('qa-wdio-author')
    expect(profile.pipeline).toHaveLength(10)
    expect(profile.costEvents).toBe(COST_EVENTS_FILENAME)
    expect(profile.resolveArtifactOwnership).toBeUndefined()
    expect(profile.phaseNotes.inputs.note).toMatch(/Halts/)
    expect(profile.phaseNotes.inputs.note).not.toMatch(/<[^>]+>/)
  })

  it('answers an unregistered skill with empty defaults rather than throwing', () => {
    expect(skillProfile('not-a-skill')).toEqual({
      pipeline: [], phaseNotes: {}, costEvents: COST_EVENTS_FILENAME,
    })
  })

  it('reserves only pinned v6 profile stages and marks absent stages not_reserved', () => {
    const profile = skillProfile('qa-plan-orchestrator-static-streamlined-v6')
    const s4 = profile.pipelineForProfile('static-s4')
    expect(s4.filter((row) => row.reservation === 'reserved').map((row) => row.stage)).toEqual([
      'experiment_prepare', 'coverage_spine', 'coverage_package', 'unified_audit', 'final_refactor',
      'semantic_evaluator_1', 'semantic_evaluator_2', 'experiment_finalize',
    ])
    expect(s4.filter((row) => row.reservation === 'not_reserved').map((row) => row.stage)).toEqual([
      'coverage_ledger', 'canonical_draft', 'coverage_xf_audit', 'checkpoint_quality_audit',
    ])
    expect(s4.some((row) => row.reservation === 'skipped')).toBe(false)
  })

  // The skill name is read off a directory listing, so a directory literally
  // named `constructor` would reach a bare index and answer with a function off
  // Object.prototype — `.pipeline` on which throws inside a route.
  it.each(['constructor', 'toString', '__proto__'])('answers %s with empty defaults', (name) => {
    expect(skillProfile(name).pipeline).toEqual([])
  })

  it('keeps the qa-plan-orchestrator default pipeline as the comprehensive 15', () => {
    expect(skillProfile('qa-plan-orchestrator').pipeline.map((row) => row.stage)).toEqual([
      'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
      'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase4_5',
      'phase5a', 'phase5b', 'phase6', 'phase7',
    ])
  })

  it('reserves the Dynamic-template-v5 sequence for a simplified stamp', () => {
    const stages = skillProfile('qa-plan-orchestrator')
      .pipelineForRun({ generator: 'simplified' })
      .map((row) => row.stage)
    expect(stages).toEqual([
      'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
      'phase_v5_analyze', 'phase_v5_outline', 'phase_v5_draft', 'phase_v5_review', 'phase_v5_refactor',
      'phase4_5', 'phase5b', 'phase7',
    ])
    for (const omitted of ['phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase6']) {
      expect(stages).not.toContain(omitted)
    }
  })

  it.each([
    ['absent run json', undefined],
    ['missing stamp', {}],
    ['unknown stamp', { generator: 'legacy' }],
    ['comprehensive stamp', { generator: 'comprehensive' }],
  ])('does not infer simplified from %s', (_label, runJson) => {
    const stages = skillProfile('qa-plan-orchestrator').pipelineForRun(runJson).map((row) => row.stage)
    expect(stages).toEqual([
      'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
      'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase4_5',
      'phase5a', 'phase5b', 'phase6', 'phase7',
    ])
  })
})
