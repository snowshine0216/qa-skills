import { describe, expect, it } from 'vitest'
import { buildExecutionScope } from '../../lib/scenario-execution/executionScope.mjs'
import { decideContinuation } from '../../lib/continuation/continuationPreconditions.mjs'

const PLAN_A = 'a'.repeat(64)
const PLAN_B = 'b'.repeat(64)
const NOW = '2026-09-16T18:00:00.000Z'
const NEW_P1_UNIT = 'scenario-02--Library-Report--consumption'

const candidates = [
  { id: 'scenario-01--Library-Report--consumption', priority: 'P0' },
  { id: 'scenario-01--Library-Report--authoring', priority: 'P0' },
  { id: 'scenario-02--Library-Report--consumption', priority: 'P1' },
  { id: 'scenario-02--Library-Report--authoring', priority: 'P1' },
  { id: 'scenario-03--Library-Report--consumption', priority: 'P2' },
  { id: 'scenario-03--Library-Report--authoring', priority: 'P2' },
]

const scenarios = [
  { id: 'scenario-01', priority: 'P0' },
  { id: 'scenario-02', priority: 'P1' },
  { id: 'scenario-03', priority: 'P2' },
]

const envIdentity = {
  envs: {
    library: {
      urls: { default: 'https://library.example.test' },
      users: { default: { user: 'qa', pass_env: 'X' } },
    },
  },
  project: 'K',
  headless: true,
}

function legacyP0Scope() {
  const { segments: _ignored, ...existing } = buildExecutionScope({
    expression: 'priority:P0',
    candidates,
    sourceDigest: 'abc',
  })
  return existing
}

function completedTask(overrides = {}) {
  return {
    status: 'completed',
    stages: { final_report: { status: 'completed' } },
    ...overrides,
  }
}

function baseContext(overrides = {}) {
  return {
    task: completedTask(),
    run: { finalized_at: '2026-09-16T00:00:00Z', strategy_test_run_dir: 'x' },
    scope: legacyP0Scope(),
    aggregate: { source_plan_sha256: PLAN_A },
    coverageManifest: {
      coverage_contract_version: 2,
      content_hash: 'abc',
      env_build_identity: envIdentity,
      execution_units: candidates,
    },
    scenarios,
    recorded: { planSha256: PLAN_A, envIdentity },
    current: { planSha256: PLAN_A, envIdentity },
    extraMarkerNames: [],
    ...overrides,
  }
}

describe('decideContinuation', () => {
  it('decideContinuation refuses plan_sha256_mismatch and env_build_identity_mismatch by name and otherwise plans the delta', () => {
    const planned = decideContinuation(baseContext(), { expression: NEW_P1_UNIT, now: NOW })
    expect(planned.ok).toBe(true)
    expect(planned.plan.segment.index).toBe(2)
    expect(planned.plan.addedIds).toHaveLength(1)
    expect(planned.plan.addedScenarioIds).toEqual(['scenario-02'])

    const planMismatch = decideContinuation(
      { ...baseContext(), current: { planSha256: PLAN_B, envIdentity } },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(planMismatch).toMatchObject({ ok: false, reason: 'plan_sha256_mismatch' })
    expect(planMismatch.detail).toMatch(/recorded a{8}.*current b{8}/)
    expect(planMismatch.detail).toMatch(/--reuse-plan-from/)

    const envMismatch = decideContinuation(
      {
        ...baseContext(),
        current: {
          planSha256: PLAN_A,
          envIdentity: {
            ...envIdentity,
            envs: {
              library: {
                ...envIdentity.envs.library,
                urls: { default: 'https://library.other.test' },
              },
            },
          },
        },
      },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(envMismatch).toMatchObject({ ok: false, reason: 'env_build_identity_mismatch' })
    expect(envMismatch.detail).toMatch(/recorded .+ current /)
    expect(envMismatch.detail).toMatch(/--reuse-plan-from/)

    const notCompleted = decideContinuation(
      { ...baseContext(), task: { status: 'in_progress', stages: { final_report: { status: 'pending' } } } },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(notCompleted).toMatchObject({ ok: false, reason: 'run_not_completed' })
    expect(notCompleted.detail).toMatch(/--resume/)

    const invalidated = decideContinuation(
      { ...baseContext(), run: { ...baseContext().run, invalidated: true } },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(invalidated).toMatchObject({ ok: false, reason: 'source_invalidated' })

    const v3 = decideContinuation(
      {
        ...baseContext(),
        coverageManifest: { ...baseContext().coverageManifest, coverage_contract_version: 3 },
      },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(v3).toMatchObject({ ok: false, reason: 'unsupported_coverage_contract_version' })

    const addsNothing = decideContinuation(baseContext(), { expression: 'priority:P0', now: NOW })
    expect(addsNothing).toMatchObject({ ok: false, reason: 'continuation_adds_nothing' })

    const digestMismatch = decideContinuation(
      {
        ...baseContext(),
        coverageManifest: { ...baseContext().coverageManifest, content_hash: 'zzz' },
      },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(digestMismatch).toMatchObject({ ok: false, reason: 'source_digest_mismatch' })

    const envUnavailable = decideContinuation(
      { ...baseContext(), current: { planSha256: PLAN_A, envIdentity: null } },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(envUnavailable).toMatchObject({ ok: false, reason: 'env_build_identity_unavailable' })

    const headlessIgnored = decideContinuation(
      {
        ...baseContext(),
        current: { planSha256: PLAN_A, envIdentity: { ...envIdentity, headless: false } },
      },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(headlessIgnored.ok).toBe(true)
  })

  it('decideContinuation refuses run_not_completed, source_invalidated, unsupported_coverage_contract_version, source_digest_mismatch and continuation_adds_nothing in that order', () => {
    const stacked = decideContinuation({
      ...baseContext(),
      task: { status: 'in_progress', stages: { final_report: { status: 'pending' } } },
      run: { ...baseContext().run, invalidated: true },
      coverageManifest: { ...baseContext().coverageManifest, coverage_contract_version: 3, content_hash: 'zzz' },
    }, { expression: 'priority:P0', now: NOW })
    expect(stacked).toMatchObject({ ok: false, reason: 'unsupported_coverage_contract_version' })

    const notCompleted = decideContinuation(
      { ...baseContext(), task: { status: 'in_progress', stages: { final_report: { status: 'pending' } } } },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(notCompleted).toMatchObject({ ok: false, reason: 'run_not_completed' })

    const invalidated = decideContinuation(
      { ...baseContext(), run: { ...baseContext().run, invalidated: true } },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(invalidated).toMatchObject({ ok: false, reason: 'source_invalidated' })

    const digestMismatch = decideContinuation(
      { ...baseContext(), coverageManifest: { ...baseContext().coverageManifest, content_hash: 'zzz' } },
      { expression: NEW_P1_UNIT, now: NOW },
    )
    expect(digestMismatch).toMatchObject({ ok: false, reason: 'source_digest_mismatch' })

    const addsNothing = decideContinuation(baseContext(), { expression: 'priority:P0', now: NOW })
    expect(addsNothing).toMatchObject({ ok: false, reason: 'continuation_adds_nothing' })
  })

  it('decideContinuation refuses source_invalidated for the Stage 4 object marker, task.status invalidated, an INVALIDATED.md marker and a hand-renamed minted run, naming the source, and accepts a runs/run-1 fixture', () => {
    const marker = decideContinuation({
      ...baseContext(),
      run: {
        ...baseContext().run,
        invalidated: { at: '2026-09-16T10:00:00.000Z', reason: 'fixture revised', sha256: 'ab'.repeat(32) },
      },
    }, { expression: NEW_P1_UNIT, now: NOW })
    expect(marker).toMatchObject({ ok: false, reason: 'source_invalidated' })
    expect(marker.detail).toMatch(/invalidated and cannot be continued \((marker|task_status|invalidated_md|renamed_run_dir)\)/)

    const taskStatus = decideContinuation({
      ...baseContext(),
      task: completedTask({ status: 'invalidated' }),
    }, { expression: NEW_P1_UNIT, now: NOW })
    expect(taskStatus).toMatchObject({ ok: false, reason: 'source_invalidated' })
    expect(taskStatus.detail).toMatch(/invalidated and cannot be continued \((marker|task_status|invalidated_md|renamed_run_dir)\)/)

    const invalidatedMd = decideContinuation({
      ...baseContext(),
      extraMarkerNames: ['INVALIDATED.md'],
    }, { expression: NEW_P1_UNIT, now: NOW })
    expect(invalidatedMd).toMatchObject({ ok: false, reason: 'source_invalidated' })
    expect(invalidatedMd.detail).toMatch(/invalidated and cannot be continued \((marker|task_status|invalidated_md|renamed_run_dir)\)/)

    const renamed = decideContinuation({
      ...baseContext(),
      run: {
        ...baseContext().run,
        strategy_test_run_dir: '/x/runs/20260910T023603Z-b2889212/strategy-test/K',
      },
      layout: { dirName: 'strategy-test', underRuns: true },
    }, { expression: NEW_P1_UNIT, now: NOW })
    expect(renamed).toMatchObject({ ok: false, reason: 'source_invalidated' })
    expect(renamed.detail).toMatch(/invalidated and cannot be continued \((marker|task_status|invalidated_md|renamed_run_dir)\)/)

    const fixture = decideContinuation({
      ...baseContext(),
      run: {
        ...baseContext().run,
        strategy_test_run_dir: '/f/runs/run-1/strategy-test/BCIN-9446',
      },
      layout: { dirName: 'run-1', underRuns: true },
    }, { expression: NEW_P1_UNIT, now: NOW })
    expect(fixture.ok).toBe(true)
    expect(fixture.reason).not.toBe('source_invalidated')
  })
})
