// S3: the per-branch io DECLARATION that turns "the artifact is missing" from a
// thing a reader has to notice into a row the S6 completeness gate can raise.
//
// Every path here is GROUNDED in the resolver the pipeline itself uses, never
// re-derived by hand. A guessed path is worse than no declaration: it
// manufactures a permanent declared-but-missing violation for a file nothing
// was ever going to write. That is exactly the trap resolvePhaseSpawnOutputFiles
// documents for phase4c's zero-groups branch.
import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { buildIoRecord, buildStageRecord } from '../../../../../lib/run-trace/events.mjs'
import { checkCompleteness } from '../../../../../lib/run-trace/completeness.mjs'
import { declaredPhaseIo, SPAWN_OUTPUT_PHASES } from '../../lib/cli/phaseDeclaredIo.mjs'
import { resolvePhaseSpawnOutputFiles } from '../../lib/promptDrafting/phasePaths.mjs'

const RUN_DIR = '/tmp/fqpo-declared-io-run'
const FEATURE = 'BCIN-1234'
const outs = (io) => io.filter((entry) => entry.direction === 'out').map((entry) => entry.path)
const ins = (io) => io.filter((entry) => entry.direction === 'in').map((entry) => entry.path)

describe('declaredPhaseIo — cached spawn outputs stay distinct from material outputs', () => {
  it.each(SPAWN_OUTPUT_PHASES)(
    '%s keeps resolvePhaseSpawnOutputFiles as the output prefix',
    (phaseId) => {
      const task = { requested_source_families: ['jira'], phase4a_shards: [], compress_groups: [] }
      const spawned = resolvePhaseSpawnOutputFiles(phaseId, FEATURE, RUN_DIR, task)
      expect(outs(declaredPhaseIo(phaseId, FEATURE, RUN_DIR, task)).slice(0, spawned.length))
        .toEqual(spawned)
    },
  )

  it('phase1 leads with resolvePhaseSpawnOutputFiles, then its context evidence', () => {
    const task = { requested_source_families: ['jira'], phase4a_shards: [], compress_groups: [] }
    const spawned = resolvePhaseSpawnOutputFiles('phase1', FEATURE, RUN_DIR, task)
    expect(outs(declaredPhaseIo('phase1', FEATURE, RUN_DIR, task)).slice(0, spawned.length))
      .toEqual(spawned)
  })

  it('tracks the phase4a shard fan-out rather than the single-file fallback', () => {
    const task = { phase4a_shards: ['grid', 'export'], phase4a_round: 1 }
    expect(outs(declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task))).toEqual([
      join(RUN_DIR, 'drafts', 'qa_plan_phase4a_shard_grid_r2.md'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4a_shard_export_r2.md'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4a_shard_grid_r2.md.usage.json'),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4a_shard_export_r2.md.usage.json'),
    ])
  })

  it('declares the recovered review round when task counters are stale', () => {
    const declared = outs(declaredPhaseIo('phase5a', FEATURE, RUN_DIR, {}, { round: 2 }))
    expect(declared).toContain(join(RUN_DIR, 'phase5a_review_output_r2.md'))
    expect(declared.every((path) => !path.includes('_r1.'))).toBe(true)
  })
})

describe('declaredPhaseIo — the non-spawn branches, each grounded in its write site', () => {
  it('phase2 declares the artifact lookup it logs as PHASE_2_COMPLETE', () => {
    expect(outs(declaredPhaseIo('phase2', FEATURE, RUN_DIR, {})))
      .toEqual([join(RUN_DIR, 'context', `artifact_lookup_${FEATURE}.md`)])
  })

  it('phase2_5 declares coverage_spine.json', () => {
    expect(outs(declaredPhaseIo('phase2_5', FEATURE, RUN_DIR, {})))
      .toEqual([join(RUN_DIR, 'coverage_spine.json')])
  })

  it('phase7 declares the final plan, wiki snapshot, and companions', () => {
    const phase7Outs = declaredPhaseIo('phase7', FEATURE, RUN_DIR, {})
      .filter((entry) => entry.direction === 'out')
    expect(phase7Outs.map((entry) => entry.path)).toEqual([
      join(RUN_DIR, 'qa_plan_final.md'),
      join(RUN_DIR, 'context', `wiki_article_${FEATURE}.md`),
      join(RUN_DIR, 'context', `finalization_record_${FEATURE}.md`),
      join(RUN_DIR, 'context', `final_plan_summary_${FEATURE}.md`),
      join(RUN_DIR, 'qa_plan_final.xmind'),
      join(RUN_DIR, 'qa_plan_final.xmindmark'),
      join(RUN_DIR, 'qa_execution_contract.json'),
      join(RUN_DIR, 'objects_classifier_output.md'),
      join(RUN_DIR, 'objects_to_create.json'),
      join(RUN_DIR, 'refine_evidence_manifest.json'),
    ])
    expect(phase7Outs.map((entry) => [entry.path.slice(RUN_DIR.length + 1), entry.declared])).toEqual([
      ['qa_plan_final.md', true],
      [`context/wiki_article_${FEATURE}.md`, false],
      [`context/finalization_record_${FEATURE}.md`, false],
      [`context/final_plan_summary_${FEATURE}.md`, false],
      ['qa_plan_final.xmind', false],
      ['qa_plan_final.xmindmark', false],
      ['qa_execution_contract.json', false],
      ['objects_classifier_output.md', false],
      ['objects_to_create.json', false],
      ['refine_evidence_manifest.json', false],
    ])
  })

  it('phase0 leads with the state files it creates', () => {
    expect(outs(declaredPhaseIo('phase0', FEATURE, RUN_DIR, {})).slice(0, 2))
      .toEqual([join(RUN_DIR, 'task.json'), join(RUN_DIR, 'run.json')])
  })

  it('phase0_5 declares no output rather than a guessed one', () => {
    expect(outs(declaredPhaseIo('phase0_5', FEATURE, RUN_DIR, {}))).toEqual([])
  })

  it('an unknown phase declares nothing at all', () => {
    expect(declaredPhaseIo('phase99', FEATURE, RUN_DIR, {})).toEqual([])
  })
})

describe('declaredPhaseIo — inputs are the phase\'s real prerequisite contract', () => {
  it('phase5b declares the four context files assertPhasePrerequisites enforces', () => {
    const task = { latest_draft_path: join(RUN_DIR, 'drafts', 'qa_plan_phase5a_r1.md') }
    expect(ins(declaredPhaseIo('phase5b', FEATURE, RUN_DIR, task))).toEqual([
      join(RUN_DIR, 'task.json'),
      join(RUN_DIR, 'run.json'),
      join(RUN_DIR, 'context', `artifact_lookup_${FEATURE}.md`),
      join(RUN_DIR, 'context', `review_notes_${FEATURE}.md`),
      join(RUN_DIR, 'context', `review_delta_${FEATURE}.md`),
      join(RUN_DIR, 'drafts', 'qa_plan_phase5a_r1.md'),
      // Not a prerequisite — the reconciliation's existsSync-guarded read,
      // declared as a shared artifact and ordered after the gate's files.
      join(RUN_DIR, 'xf_audit.json'),
    ])
  })

  it('simplified phase5b declares artifact lookup and the 4.5 draft, not 5a notes', () => {
    const task = {
      generator: 'simplified',
      latest_draft_path: join(RUN_DIR, 'drafts', 'qa_plan_phase4_5_r1.md'),
    }
    expect(ins(declaredPhaseIo('phase5b', FEATURE, RUN_DIR, task))).toEqual([
      join(RUN_DIR, 'task.json'),
      join(RUN_DIR, 'run.json'),
      join(RUN_DIR, 'context', `artifact_lookup_${FEATURE}.md`),
      join(RUN_DIR, 'drafts', 'qa_plan_phase4_5_r1.md'),
      join(RUN_DIR, 'xf_audit.json'),
    ])
  })
})

// The bug this section exists to prevent from returning: inputs used to be
// sourced from resolvePhasePrerequisiteFiles ALONE, which is a prerequisite
// GATE ("refuse to start unless these exist") and has entries for six phases
// only. Every other phase therefore declared no inputs at all, and BCIN-8194's
// pilot rendered seven phases — phase0, phase0_5, phase1, phase2, phase2_5,
// phase4_5, phase7 — with "no declared inputs" on a run where all seven had
// read files. The gate table is still used; it is no longer the only source.
describe('declaredPhaseIo — every phase declares the state it reads', () => {
  const PIPELINE = [
    'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification', 'phase3', 'phase4a',
    'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7',
  ]

  it.each(PIPELINE)('%s declares the two state files loadState reads', (phaseId) => {
    const declared = ins(declaredPhaseIo(phaseId, FEATURE, RUN_DIR, {}))
    expect(declared).toContain(join(RUN_DIR, 'task.json'))
    expect(declared).toContain(join(RUN_DIR, 'run.json'))
  })

  it('leaves no phase in the pipeline with an empty input set', () => {
    const empty = PIPELINE.filter((phaseId) => ins(declaredPhaseIo(phaseId, FEATURE, RUN_DIR, {})).length === 0)
    expect(empty).toEqual([])
  })

  // phase0 CREATES task.json and run.json. On a fresh run they do not exist
  // when it opens, so it reads them optionally — `declared: false` keeps them
  // out of the required-input count instead of reporting the normal first-run
  // shape as a missing input.
  it('phase0 reads the state files optionally, because it is the phase that creates them', () => {
    const state = declaredPhaseIo('phase0', FEATURE, RUN_DIR, {})
      .filter((entry) => entry.direction === 'in' && entry.path.endsWith('.json'))
    expect(state.every((entry) => entry.declared === false)).toBe(true)
  })

  it('phase5b requires the state files it resumes from', () => {
    const state = declaredPhaseIo('phase5b', FEATURE, RUN_DIR, {})
      .find((entry) => entry.path === join(RUN_DIR, 'task.json'))
    expect(state.declared).toBe(true)
  })
})

describe('declaredPhaseIo — the per-phase reads, each grounded in its read site', () => {
  // runPhase0_5.mjs:25 — readCarriedForwardUxEvidence stats this exact path,
  // and a missing file reads as 0 bytes because its absence IS the answer.
  it('phase0_5 declares the figma metadata it weighs, optionally', () => {
    const entry = declaredPhaseIo('phase0_5', FEATURE, RUN_DIR, {})
      .find((row) => row.path === join(RUN_DIR, 'context', `figma_metadata_${FEATURE}.md`))
    expect(entry).toMatchObject({ direction: 'in', declared: false })
  })

  // phase7PlanPromotion.mjs:23 normalizes task.latest_draft_path and :66 reads
  // it — the draft it promotes to qa_plan_final.md.
  it('phase7 declares the draft it promotes', () => {
    const task = { latest_draft_path: join(RUN_DIR, 'drafts', 'qa_plan_phase6_r1.md') }
    expect(ins(declaredPhaseIo('phase7', FEATURE, RUN_DIR, task)))
      .toContain(join(RUN_DIR, 'drafts', 'qa_plan_phase6_r1.md'))
  })

  // :55 reads it only `if` it is there, to lift the Jira summary into the
  // finalization record.
  it('phase7 declares the jira issue artifact optionally', () => {
    const entry = declaredPhaseIo('phase7', FEATURE, RUN_DIR, {})
      .find((row) => row.path === join(RUN_DIR, 'context', `jira_issue_${FEATURE}.md`))
    expect(entry).toMatchObject({ direction: 'in', declared: false })
  })

  it('phase7 declares the run-local execution-gate canonical and provenance pair as optional inputs', () => {
    const entries = declaredPhaseIo('phase7', FEATURE, RUN_DIR, {})
    for (const name of [
      `execution_gate_assignments_${FEATURE}.json`,
      `execution_gate_assignments_${FEATURE}.provenance.json`,
    ]) {
      const entry = entries.find((row) => row.path === join(RUN_DIR, 'context', name))
      expect(entry).toMatchObject({ direction: 'in', declared: false })
    }
  })

  // A phase must not declare the same file twice — the artifact ledger keys on
  // path, so a duplicate inflates declared_in and makes the count disagree with
  // the list the dashboard renders beside it.
  it('never declares the same path twice', () => {
    const task = { latest_draft_path: join(RUN_DIR, 'drafts', 'qa_plan_phase5a_r1.md') }
    for (const phaseId of ['phase0', 'phase5b', 'phase6', 'phase7']) {
      const paths = ins(declaredPhaseIo(phaseId, FEATURE, RUN_DIR, task))
      expect(new Set(paths).size, phaseId).toBe(paths.length)
    }
  })
})

describe('declaredPhaseIo — purity', () => {
  it('is a pure function of its arguments: same input, byte-identical output twice', () => {
    const task = { phase4a_shards: ['a'], phase4a_round: 0 }
    expect(JSON.stringify(declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task)))
      .toBe(JSON.stringify(declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task)))
  })

  it('does not mutate the task it is given', () => {
    const task = { phase4a_shards: ['a'], phase4a_round: 0 }
    const before = JSON.stringify(task)
    declaredPhaseIo('phase4a', FEATURE, RUN_DIR, task)
    expect(JSON.stringify(task)).toBe(before)
  })

  it('survives a missing task without throwing', () => {
    expect(() => declaredPhaseIo('phase4a', FEATURE, RUN_DIR, undefined)).not.toThrow()
  })
})

describe('declaredPhaseIo — Phase 7 companions do not fail completeness', () => {
  it('a Phase 7 close with qa_plan_final.md and no wiki snapshot is not missing_declared_artifact', () => {
    const ts = '2026-08-14T00:00:00.000Z'
    const io = declaredPhaseIo('phase7', FEATURE, RUN_DIR, {})
      .filter((entry) => entry.direction === 'out')
      .map((entry) => buildIoRecord({
        stage: 'phase7',
        attempt: 1,
        timestamp: ts,
        direction: 'out',
        path: entry.path,
        declared: entry.declared,
        present: entry.path === join(RUN_DIR, 'qa_plan_final.md'),
      }))
    const result = checkCompleteness({
      pipeline: [{ gate: 'phase_7_finalization', stage: 'phase7', index: 0 }],
      costEvents: [
        { kind: 'start', stage: 'phase7', attempt: 1, timestamp: ts, lifecycle: 'open' },
        { kind: 'end', stage: 'phase7', attempt: 1, timestamp: ts, lifecycle: 'close' },
      ],
      traceRecords: [
        buildStageRecord({ stage: 'phase7', attempt: 1, timestamp: ts, lifecycle: 'open' }),
        buildStageRecord({ stage: 'phase7', attempt: 1, timestamp: ts, lifecycle: 'close' }),
        ...io,
      ],
      status: 'finalized',
    })
    expect(result.violations.filter((row) => row.type === 'missing_declared_artifact')).toEqual([])
  })
})
