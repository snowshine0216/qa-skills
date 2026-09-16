// B1 — what each qa-browser-test stage declares it reads and writes.
//
// The discipline this file pins is the same one qa-plan-orchestrator's
// phaseDeclaredIo states in its header: a GUESSED path is strictly worse than no
// declaration, because the completeness gate turns "declared but absent" into a
// violation, and a path no branch was ever going to write becomes a permanent
// false one. So every entry is grounded in the read or write site that produces
// it, and a path this module cannot resolve is left out rather than guessed.
//
// What CHANGED (leftovers-after-dashboard-enhancements.md §1): twelve of the
// thirteen stages used to declare no inputs at all, which was true of the
// declaration and false of the stage — loadState reads task.json and run.json on
// every stage without exception. The old header justified each absence with a
// reason about OUTPUTS. This file's "no stage has an empty input set" case is
// what stops that from coming back.
import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { declaredStageIo } from '../../lib/trace/stageDeclaredIo.mjs'
import { declaredOutputsFor } from '../../lib/trace/stageDeclaredOutputs.mjs'
import { STAGE_HANDLERS } from '../../lib/pipeline/stageDispatch.mjs'
import { TRACE_PIPELINE } from '../../lib/run-context/stagePipeline.mjs'

const RUN_DIR = '/runs/BCIN-8194'

const ins = (io) => io.filter((row) => row.direction === 'in')
const outs = (io) => io.filter((row) => row.direction === 'out')
const paths = (rows) => rows.map((row) => row.path)

const STATE_IN = [
  { direction: 'in', path: join(RUN_DIR, 'task.json'), declared: true },
  { direction: 'in', path: join(RUN_DIR, 'run.json'), declared: true },
]

describe('declaredStageIo', () => {
  // The dispatcher's table is the population, not this module's own keys: a stage
  // added to STAGE_HANDLERS without an entry here would otherwise declare nothing
  // and pass every other case in this file.
  it('leaves no stage in STAGE_HANDLERS with an empty input set', () => {
    const empty = Object.keys(STAGE_HANDLERS).filter((stage) => ins(declaredStageIo(stage, RUN_DIR)).length === 0)
    expect(empty).toEqual([])
  })

  it('leaves no stage in STAGE_HANDLERS with an empty output set', () => {
    const empty = Object.keys(STAGE_HANDLERS).filter((stage) => outs(declaredStageIo(stage, RUN_DIR)).length === 0)
    expect(empty).toEqual([])
  })

  it('declares the two state files loadState reads, for every stage', () => {
    for (const stage of Object.keys(STAGE_HANDLERS)) {
      const declared = paths(ins(declaredStageIo(stage, RUN_DIR)))
      expect(declared.slice(0, 2), stage).toEqual([join(RUN_DIR, 'task.json'), join(RUN_DIR, 'run.json')])
    }
  })

  // init CREATES the state files. On a fresh run they are absent when it opens,
  // which is the normal shape rather than a missing input — the same reason
  // phaseDeclaredIo makes them optional for phase0.
  it('init reads the state files optionally, because it is the stage that creates them', () => {
    const state = ins(declaredStageIo('init', RUN_DIR)).filter((row) => row.path.endsWith('.json') && !row.path.includes('seed'))
    expect(state.every((row) => row.declared === false)).toBe(true)
  })

  it('every other stage requires the state files it resumes from', () => {
    for (const stage of Object.keys(STAGE_HANDLERS).filter((name) => name !== 'init')) {
      const task = ins(declaredStageIo(stage, RUN_DIR)).find((row) => row.path === join(RUN_DIR, 'task.json'))
      expect(task.declared, stage).toBe(true)
    }
  })

  it('declares init’s optional seed lock, core writes, and browser-preflight evidence', () => {
    expect(declaredStageIo('init', RUN_DIR)).toEqual([
      { direction: 'in', path: join(RUN_DIR, 'task.json'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'run.json'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'objects_to_create.seed.json'), declared: false },
      { direction: 'out', path: join(RUN_DIR, 'task.json'), declared: true },
      { direction: 'out', path: join(RUN_DIR, 'run.json'), declared: true },
      { direction: 'out', path: join(RUN_DIR, 'context', 'environment.json'), declared: true },
      { direction: 'out', path: join(RUN_DIR, 'context', 'browser_preflight.json'), declared: false },
      { direction: 'out', path: join(RUN_DIR, 'context', 'playwright.config.json'), declared: false },
    ])
  })

  it('explains an omitted optional seed when the run state proves none was supplied', () => {
    const seed = ins(declaredStageIo('init', RUN_DIR, { activations: { seedOmitted: true } }))
      .find((row) => row.path.endsWith('objects_to_create.seed.json'))

    expect(seed).toMatchObject({
      artifact_state: 'not_supplied',
      applicability_reason: expect.any(String),
      activation_condition: expect.any(String),
      impact: expect.any(String),
    })
  })

  it('declares what dependency_classification reads', () => {
    expect(ins(declaredStageIo('dependency_classification', RUN_DIR))).toEqual([
      ...STATE_IN,
      { direction: 'in', path: join(RUN_DIR, 'events.jsonl'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'context', 'qa_plan_input.md'), declared: true },
      { direction: 'in', path: join(RUN_DIR, 'context', 'environment.json'), declared: true },
    ])
  })

  it('declares what test_objects_manifest reads and its optional outputs', () => {
    expect(ins(declaredStageIo('test_objects_manifest', RUN_DIR))).toEqual([
      ...STATE_IN,
      { direction: 'in', path: join(RUN_DIR, 'objects_to_create', 'manifest.json'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'context', 'inventory_reuse_manifest.json'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'context', 'qa_plan_input.md'), declared: true },
    ])
    expect(outs(declaredStageIo('test_objects_manifest', RUN_DIR))).toEqual([
      { direction: 'out', path: join(RUN_DIR, 'test_objects_manifest.json'), declared: false },
      { direction: 'out', path: join(RUN_DIR, 'test_objects_manifest.md'), declared: false },
    ])
  })

  it('attributes canonical stage artifacts without promising conditional branches', () => {
    const expected = {
      dependency_classification: ['objects_audit_report.md', 'dependency_classifier_output.json'],
      profile_collection: ['profiles_snapshot.json'],
      test_plan: ['coverage_execution_manifest.json'],
      review: ['review_result.md'],
      user_plan_approval: ['user_approval_result.json'],
      execution: ['coverage_v3_metrics.json'],
      final_report: ['run_usage.json'],
      repro_report: ['reverification_report.md'],
      suggestion_generation: ['improvement_suggestions.md'],
      github_issues: ['product_defects_triage.json'],
    }
    for (const [stage, suffixes] of Object.entries(expected)) {
      const rows = outs(declaredStageIo(stage, RUN_DIR))
      for (const suffix of suffixes) {
        const row = rows.find((candidate) => candidate.path.endsWith(suffix))
        expect(row, `${stage} should attribute ${suffix}`).toBeTruthy()
        expect(row.declared, `${stage} ${suffix} is branch-dependent`).toBe(false)
      }
    }
  })

  it('lets an explicit v3 contract dictate outputs without mixing legacy v2 artifacts', () => {
    const dependencyOutputs = paths(outs(declaredStageIo('dependency_classification', RUN_DIR, {
      contractVersion: 3,
    })))
    expect(dependencyOutputs).toContain(join(RUN_DIR, 'objects_to_create', 'manifest.json'))
    expect(dependencyOutputs).toContain(join(RUN_DIR, 'objects_to_create.json'))

    const testPlanOutputs = paths(outs(declaredStageIo('test_plan', RUN_DIR, {
      contractVersion: 3,
    })))
    expect(testPlanOutputs).toEqual([join(RUN_DIR, 'coverage_execution_manifest.json')])

    const dependencyDeclarations = declaredOutputsFor('dependency_classification', RUN_DIR, {
      contractVersion: 3,
    })
    expect(dependencyDeclarations.filter((row) => row.artifact_state !== 'not_applicable').map((row) => row.path))
      .not.toContain(join(RUN_DIR, 'objects_to_create.json'))
  })

  it('emits contract and activation-driven artifact states without consulting the filesystem', () => {
    const outputs = declaredOutputsFor('user_plan_approval', RUN_DIR, {
      contractVersion: 3,
      activations: { skipConfirm: true },
    })
    expect(outputs).toContainEqual({
      path: join(RUN_DIR, 'v3_user_feedback.md'),
      declared: false,
      artifact_state: 'skipped',
      applicability_reason: 'no feedback was solicited because --skip-confirm accepted the frozen manifest',
      activation_condition: 'coverage contract v3 approval is rejected with operator feedback',
      impact: 'none; the accepted frozen-manifest digest is recorded on the stage instead',
    })

    const legacy = declaredOutputsFor('dependency_classification', RUN_DIR, { contractVersion: 3 })
      .find((row) => row.path.endsWith('objects_audit_report.md'))
    expect(legacy).toMatchObject({
      artifact_state: 'not_applicable',
      applicability_reason: 'objects_audit_report.md is a legacy v1/v2 seed-audit artifact',
    })

    const rejected = declaredOutputsFor('user_plan_approval', RUN_DIR, {
      contractVersion: 3,
      activations: { feedbackRejected: true },
    })
    expect(rejected).toContainEqual({
      path: join(RUN_DIR, 'v3_user_feedback.md'),
      declared: true,
      artifact_state: 'missing_required',
      applicability_reason: 'operator rejection activated the required v3 feedback artifact',
      activation_condition: 'coverage contract v3 approval is rejected with operator feedback',
      impact: 'regeneration cannot proceed without the operator feedback captured here',
    })
  })

  it('gives every v3 output a complete structured applicability record', () => {
    for (const stage of Object.keys(STAGE_HANDLERS)) {
      for (const output of declaredOutputsFor(stage, RUN_DIR, { contractVersion: 3 })) {
        expect(output, `${stage} ${output.path}`).toEqual(expect.objectContaining({
          artifact_state: expect.any(String),
          applicability_reason: expect.any(String),
          activation_condition: expect.any(String),
          impact: expect.any(String),
        }))
      }
    }
  })

  it('lets an explicit v2 contract select sharded v2 outputs without legacy or v3 artifacts', () => {
    const outputNames = (stage) => paths(outs(declaredStageIo(stage, RUN_DIR, { contractVersion: 2 })))
    expect(outputNames('dependency_classification')).toContain(join(RUN_DIR, 'objects_to_create', 'manifest.json'))
    expect(outputNames('dependency_classification')).not.toContain(join(RUN_DIR, 'objects_to_create.json'))
    expect(outputNames('test_plan')).toContain(join(RUN_DIR, 'test_progress', 'manifest.json'))
    expect(outputNames('test_plan')).not.toContain(join(RUN_DIR, 'test_progress.md'))
    expect(outputNames('user_plan_approval')).toContain(join(RUN_DIR, 'user_approval_result.json'))
    expect(outputNames('user_plan_approval')).not.toContain(join(RUN_DIR, 'v3_user_feedback.md'))
    expect(outputNames('execution').some((path) => path.includes('coverage_v3_'))).toBe(false)
  })

  it('requires the GitHub suggestion disposition artifact on every completed github_issues phase', () => {
    const row = outs(declaredStageIo('github_issues', RUN_DIR))
      .find((candidate) => candidate.path.endsWith('github_issues_filed.json'))
    expect(row).toEqual({
      direction: 'out',
      path: join(RUN_DIR, 'github_issues_filed.json'),
      declared: true,
    })
  })

  it('declares final_report’s one output beside the inputs it reads', () => {
    expect(declaredStageIo('final_report', RUN_DIR)).toEqual([
      ...STATE_IN,
      { direction: 'in', path: join(RUN_DIR, 'final_report.md'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'events.jsonl'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'coverage_execution_manifest.json'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'execution_scope.json'), declared: false },
      { direction: 'out', path: join(RUN_DIR, 'final_report.md'), declared: true },
      { direction: 'out', path: join(RUN_DIR, 'run_usage.json'), declared: false },
    ])
  })

  it('declares what repro_report reads, including the report the subagent is pointed at', () => {
    expect(declaredStageIo('repro_report', RUN_DIR)).toEqual([
      ...STATE_IN,
      { direction: 'in', path: join(RUN_DIR, 'coverage_execution_manifest.json'), declared: false },
      { direction: 'in', path: join(RUN_DIR, 'context', 'environment.json'), declared: true },
      { direction: 'in', path: join(RUN_DIR, 'final_report.md'), declared: false },
      { direction: 'out', path: join(RUN_DIR, 'reverification_report.md'), declared: false },
      { direction: 'out', path: join(RUN_DIR, 'reverification_data.json'), declared: false },
    ])
  })

  // The frozen manifest exists only on a coverage-contract v2/v3 run, and every
  // read of it passes a null default. Declaring it required would report the
  // normal v1 shape as a missing input — the trap `declared: false` exists for.
  it('declares the frozen coverage manifest optionally wherever it is read', () => {
    const readers = ['test_plan', 'review', 'user_plan_approval', 'object_creation', 'execution', 'final_report', 'repro_report']
    for (const stage of readers) {
      const manifest = ins(declaredStageIo(stage, RUN_DIR))
        .find((row) => row.path === join(RUN_DIR, 'coverage_execution_manifest.json'))
      expect(manifest, stage).toBeTruthy()
      expect(manifest.declared, stage).toBe(false)
    }
  })

  // context/environment.json is written unconditionally by initScaffold.mjs:50,
  // so a stage that reads it can require it even though every reader passes a
  // `{}` fallback.
  it('requires context/environment.json wherever it is read', () => {
    const readers = ['dependency_classification', 'test_plan', 'review', 'execution', 'repro_report']
    for (const stage of readers) {
      const env = ins(declaredStageIo(stage, RUN_DIR)).find((row) => row.path === join(RUN_DIR, 'context', 'environment.json'))
      expect(env, stage).toBeTruthy()
      expect(env.declared, stage).toBe(true)
    }
  })

  // The two reads this module deliberately cannot name: run-artifacts'
  // repository boundary owns the `test_progress.md` and `objects_to_create.json`
  // literals (test/run-artifacts/repositoryBoundary.test.mjs), and this module is
  // not on that allowlist. The omission is the boundary holding, not an oversight
  // — which is only safe to leave undeclared because the state files already put
  // every stage above an empty input set.
  it('attributes repository-owned legacy artifacts only to their producer stages', () => {
    for (const stage of Object.keys(STAGE_HANDLERS)) {
      for (const row of declaredStageIo(stage, RUN_DIR)) {
        if (row.path.endsWith('test_progress.md')) expect(stage).toBe('test_plan')
        if (row.path.endsWith('objects_to_create.json')) {
          expect(['dependency_classification', 'object_creation']).toContain(stage)
        }
      }
    }
  })

  it('answers an empty list for a name that is not a stage at all', () => {
    expect(declaredStageIo('not_a_stage', RUN_DIR)).toEqual([])
    expect(declaredStageIo(undefined, RUN_DIR)).toEqual([])
  })

  // Object.prototype pollution, the same trap stageHandlerFor's Object.hasOwn
  // guard exists for: an inherited member is truthy and would be called.
  it('answers an empty list for an inherited Object member', () => {
    expect(declaredStageIo('constructor', RUN_DIR)).toEqual([])
    expect(declaredStageIo('toString', RUN_DIR)).toEqual([])
  })

  it('declares nothing for a stage the pipeline does not list', () => {
    const known = new Set(TRACE_PIPELINE.map((entry) => entry.stage))
    for (const stage of ['prep-batch', 'dispatch-batch', 'commit-batch']) {
      expect(known.has(stage)).toBe(false)
      expect(declaredStageIo(stage, RUN_DIR)).toEqual([])
    }
  })

  it('emits inputs before outputs, and absolute paths under the run dir', () => {
    for (const entry of TRACE_PIPELINE) {
      const io = declaredStageIo(entry.stage, RUN_DIR)
      const firstOut = io.findIndex((row) => row.direction === 'out')
      const lastIn = io.map((row) => row.direction).lastIndexOf('in')
      if (firstOut !== -1 && lastIn !== -1) expect(lastIn).toBeLessThan(firstOut)
      for (const row of io) expect(row.path.startsWith(RUN_DIR)).toBe(true)
    }
  })

  // The artifact ledger keys on path, so one path declared twice in the same
  // direction inflates `declared_in` and makes the count disagree with the list
  // rendered beside it.
  it('declares no path twice in the same direction', () => {
    for (const entry of TRACE_PIPELINE) {
      for (const direction of [ins, outs]) {
        const rows = paths(direction(declaredStageIo(entry.stage, RUN_DIR)))
        expect(new Set(rows).size, entry.stage).toBe(rows.length)
      }
    }
  })
})
