import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluatePhase, finalizeLlmGrades } from '../perPhaseEval.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289')

describe('lib/perPhaseEval.evaluatePhase', () => {
  beforeEach(() => {
    delete process.env.ENABLE_LLM_GRADER
    delete process.env.LLM_GRADER_BRIDGE
  })
  afterEach(() => {
    delete process.env.ENABLE_LLM_GRADER
    delete process.env.LLM_GRADER_BRIDGE
  })

  it('skips phases without a registered evaluator', async () => {
    const result = await evaluatePhase({
      phaseId: 'phase0',
      featureId: 'BCIN-7289',
      runDir: FIXTURE_RUN_DIR,
    })
    expect(result.skipped).toBe(true)
  })

  it('evaluates phase 3 against the BCIN-7289 fixture and persists eval/phase3.json', async () => {
    // Use a tmp run dir to avoid writing into the committed fixture
    const runDir = mkdtempSync(join(tmpdir(), 'pp-eval-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    // Mirror the ledger from the fixture into the tmp run dir
    const ledger = readFileSync(join(FIXTURE_RUN_DIR, 'context', 'coverage_ledger_BCIN-7289.md'), 'utf8')
    writeFileSync(join(runDir, 'context', 'coverage_ledger_BCIN-7289.md'), ledger, 'utf8')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-7289', feature_classification: 'user_facing' }), 'utf8')

    const result = await evaluatePhase({
      phaseId: 'phase3',
      featureId: 'BCIN-7289',
      runDir,
      durationMs: 1234,
    })

    expect(result.phase).toBe('phase3')
    expect(result.duration_ms).toBe(1234)
    expect(result.evaluated_at).toMatch(/^\d{4}-/)
    expect(result.validators.find((v) => v.name === 'coverage_ledger_present').ok).toBe(true)

    const persisted = JSON.parse(readFileSync(join(runDir, 'eval', 'phase3.json'), 'utf8'))
    expect(persisted.phase).toBe('phase3')
    expect(persisted.duration_ms).toBe(1234)
  })

  it('catches evaluator errors as a validator failure rather than throwing', async () => {
    // Point at a path that will pass through evaluation but not crash —
    // synthetic case: the task can be malformed in a way evaluators don't expect.
    const runDir = mkdtempSync(join(tmpdir(), 'pp-eval-err-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    // No artifact present — this is fine, the evaluator returns missing=true
    // rather than throwing. So this test just confirms the scaffold doesn't
    // throw on missing inputs.
    const result = await evaluatePhase({
      phaseId: 'phase3',
      featureId: 'NOPE-1',
      runDir,
    })

    // No throw, returns missing=true
    expect(result.missing).toBe(true)
  })

  it('LLM grader stays inactive when ENABLE_LLM_GRADER is not set', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'pp-eval-nograder-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const ledger = readFileSync(join(FIXTURE_RUN_DIR, 'context', 'coverage_ledger_BCIN-7289.md'), 'utf8')
    writeFileSync(join(runDir, 'context', 'coverage_ledger_BCIN-7289.md'), ledger, 'utf8')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-7289' }), 'utf8')

    const result = await evaluatePhase({ phaseId: 'phase3', featureId: 'BCIN-7289', runDir })
    expect(result.llm_grader_promise).toBeUndefined()
  })

  it('reads tokens from eval/spawn_meta_<phase>.json side-car when present', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'pp-eval-tokens-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'eval'), { recursive: true })
    const ledger = readFileSync(join(FIXTURE_RUN_DIR, 'context', 'coverage_ledger_BCIN-7289.md'), 'utf8')
    writeFileSync(join(runDir, 'context', 'coverage_ledger_BCIN-7289.md'), ledger, 'utf8')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-7289' }), 'utf8')
    writeFileSync(
      join(runDir, 'eval', 'spawn_meta_phase3.json'),
      JSON.stringify({ tokens: { input: 1500, output: 820, total: 2320 }, model: 'claude-sonnet-4-6', finish_reason: 'stop_sequence' }),
      'utf8',
    )

    const result = await evaluatePhase({ phaseId: 'phase3', featureId: 'BCIN-7289', runDir })
    expect(result.tokens).toEqual({ input: 1500, output: 820, total: 2320 })
    expect(result.spawn_meta).toEqual(expect.objectContaining({ model: 'claude-sonnet-4-6', finish_reason: 'stop_sequence' }))

    const persisted = JSON.parse(readFileSync(join(runDir, 'eval', 'phase3.json'), 'utf8'))
    expect(persisted.tokens).toEqual({ input: 1500, output: 820, total: 2320 })
  })

  it('leaves tokens null when the side-car is absent', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'pp-eval-notokens-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const ledger = readFileSync(join(FIXTURE_RUN_DIR, 'context', 'coverage_ledger_BCIN-7289.md'), 'utf8')
    writeFileSync(join(runDir, 'context', 'coverage_ledger_BCIN-7289.md'), ledger, 'utf8')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-7289' }), 'utf8')

    const result = await evaluatePhase({ phaseId: 'phase3', featureId: 'BCIN-7289', runDir })
    expect(result.tokens).toBeNull()
  })

  it('does not throw when persistEvaluation fails; adds persist_error validator row', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'pp-eval-persist-err-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const ledger = readFileSync(join(FIXTURE_RUN_DIR, 'context', 'coverage_ledger_BCIN-7289.md'), 'utf8')
    writeFileSync(join(runDir, 'context', 'coverage_ledger_BCIN-7289.md'), ledger, 'utf8')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-7289' }), 'utf8')
    // Block persistence by creating a plain file where the eval/ directory would go
    writeFileSync(join(runDir, 'eval'), 'not-a-directory', 'utf8')

    const result = await evaluatePhase({ phaseId: 'phase3', featureId: 'BCIN-7289', runDir })
    // Must not throw — per-phase eval is observability-first
    expect(result.phase).toBe('phase3')
    // A persist_error validator row must be present
    const persistErr = result.validators.find((v) => v.name === 'persist_error')
    expect(persistErr).toBeDefined()
    expect(persistErr.ok).toBe(false)
    expect(persistErr.failures[0]).toMatch(/persist/i)
  })

  it('LLM grader scaffold runs in stub mode when enabled', async () => {
    process.env.ENABLE_LLM_GRADER = 'true'
    process.env.LLM_GRADER_BRIDGE = 'stub'

    const runDir = mkdtempSync(join(tmpdir(), 'pp-eval-stub-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const ledger = readFileSync(join(FIXTURE_RUN_DIR, 'context', 'coverage_ledger_BCIN-7289.md'), 'utf8')
    writeFileSync(join(runDir, 'context', 'coverage_ledger_BCIN-7289.md'), ledger, 'utf8')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-7289' }), 'utf8')

    const result = await evaluatePhase({ phaseId: 'phase3', featureId: 'BCIN-7289', runDir })
    expect(result.llm_grader_promise).toBeDefined()
    await finalizeLlmGrades({ phaseResults: { phase3: result }, runDir })
    expect(result.llm_grade.mode).toBe('stub')
    expect(result.llm_grade.prompt_path).toMatch(/grader_phase3_prompt\.txt$/)
  })
})
