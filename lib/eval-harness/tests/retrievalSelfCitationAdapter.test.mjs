// The self-citation case, driven through the real harness.
//
// The scorer has its own unit tests; this proves the case is WIRED — that the
// adapter validates, that the committed fixture and cases file agree, and that
// running the batch produces a report carrying the score. Four handoffs
// recorded blind spot 8 as "no lib/eval-harness consumer exists"; a test of the
// scorer alone would leave that still true.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runBatch } from '../runBatch.mjs'
import { adapter, defaultCasesPath } from '../adapters/retrievalSelfCitation.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const loadCases = () => JSON.parse(readFileSync(defaultCasesPath, 'utf8')).cases

// run-eval.mjs resolves a relative fixture against the repo root; this does the
// same, so the test drives the case exactly as the CLI does rather than a
// rewritten copy of it.
const absolute = (caseDef) => ({ ...caseDef, fixture: join(REPO_ROOT, caseDef.fixture) })

describe('the retrieval-self-citation adapter', () => {
  it('is a valid adapter with one non-retryable stage and NO gates', () => {
    expect(adapter.name).toBe('retrieval-self-citation')
    expect(adapter.stages.map((stage) => stage.id)).toEqual(['retrieval_self_citation'])
    expect(adapter.stages[0].retryable).toBe(false)
    // Empty on purpose. Whether a run should FAIL because it cited itself is a
    // policy nobody has decided, and an eval case is the wrong place to decide
    // it silently — plan S11 §3's own instruction.
    expect(adapter.gates).toEqual({})
  })

  it('ships exactly one committed case, and its fixture exists', () => {
    const cases = loadCases()
    expect(cases).toHaveLength(1)
    expect(() => readFileSync(join(REPO_ROOT, cases[0].fixture), 'utf8')).not.toThrow()
  })

  it('scores the committed case end to end through runBatch', async () => {
    const runRoot = mkdtempSync(join(tmpdir(), 'eval-self-citation-'))
    try {
      const report = await runBatch(adapter, loadCases().map(absolute), {
        concurrency: 1,
        runRoot,
        runId: 'test-run',
        judgeMode: 'stub',
      })

      expect(report.cases).toHaveLength(1)
      const [caseReport] = report.cases
      expect(caseReport.verdict).toBe('pass')

      const scored = caseReport.stages[0].evaluation.self_citation
      expect(scored.measurable).toBe(true)
      // The fixture holds 5 retrieved articles: 3 independent, 1 written by a
      // prior BCIN-8194 run, and 1 with no provenance that is excluded from the
      // denominator rather than assumed independent.
      expect(scored.retrieved_total).toBe(5)
      expect(scored.counted).toBe(4)
      expect(scored.score).toBe(0.75)
      expect(scored.self_cited).toEqual(['advanced-sort-editor-column-axis-metric-sort-library-report-BCIN-8194'])
      expect(scored.unknown_provenance).toEqual(['operational-webstation-login'])
    } finally {
      rmSync(runRoot, { recursive: true, force: true })
    }
  })

  it('reports an unscoreable retrieval as missing rather than as a perfect score', async () => {
    const runRoot = mkdtempSync(join(tmpdir(), 'eval-self-citation-empty-'))
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'eval-self-citation-fixture-'))
    const fixture = join(fixtureRoot, 'empty.json')
    try {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(fixture, JSON.stringify({ feature_key: 'BCIN-0000', retrieved: [] }), 'utf8')

      const report = await runBatch(adapter, [{ id: 'empty', featureId: 'BCIN-0000', fixture }], {
        concurrency: 1, runRoot, runId: 'test-run', judgeMode: 'stub',
      })

      const stage = report.cases[0].stages[0]
      expect(stage.evaluation.self_citation.score).toBeNull()
      expect(stage.evaluation.missing).toBe(true)
      expect(stage.evaluation.validators[0].detail).toMatch(/retrieved nothing/)
    } finally {
      rmSync(runRoot, { recursive: true, force: true })
      rmSync(fixtureRoot, { recursive: true, force: true })
    }
  })
})
