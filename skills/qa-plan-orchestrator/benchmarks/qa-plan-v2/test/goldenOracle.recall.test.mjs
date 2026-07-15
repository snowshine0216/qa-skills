import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseJudgeVerdicts,
  fillRubric,
  extractScenariosForDupGate,
  buildRecallManifest,
} from '../lib/goldenOracle.mjs'

describe('parseJudgeVerdicts', () => {
  it('computes recall and duplicate rate from structured verdicts', () => {
    const result = {
      rubric_version: 'v2',
      per_leaf: [
        { leaf: 'Integer', verdict: 'covered', evidence: 'Sort integer metric' },
        { leaf: 'HTML', verdict: 'missed', evidence: '' },
      ],
      dup_pairs: [{ a: 'A', b: 'B', verdict: 'duplicate' }, { a: 'C', b: 'D', verdict: 'distinct' }],
    }
    const out = parseJudgeVerdicts(result, { totalScenarios: 10 })
    expect(out.recall).toBeCloseTo(0.5)
    expect(out.duplicateRate).toBeCloseTo(0.1) // 1 dup pair / 10 scenarios
    expect(out.perLeaf).toHaveLength(2)
  })

  it('carries rubric_version through into the score record', () => {
    const out = parseJudgeVerdicts({ rubric_version: 'v2', per_leaf: [], dup_pairs: [] }, { totalScenarios: 5 })
    expect(out.rubricVersion).toBe('v2')
  })

  it('rejects a covered verdict with empty-string evidence instead of silently counting it', () => {
    const result = {
      rubric_version: 'v2',
      per_leaf: [{ leaf: 'Integer', verdict: 'covered', evidence: '' }],
      dup_pairs: [],
    }
    expect(() => parseJudgeVerdicts(result, { totalScenarios: 1 }))
      .toThrow(/Integer/)
  })

  it('rejects a covered verdict with a missing evidence field', () => {
    const result = {
      rubric_version: 'v2',
      per_leaf: [{ leaf: 'HTML', verdict: 'covered' }],
      dup_pairs: [],
    }
    expect(() => parseJudgeVerdicts(result, { totalScenarios: 1 }))
      .toThrow(/HTML/)
  })

  it('does not require evidence on missed verdicts (rubric: quote or "" if missed)', () => {
    const result = {
      rubric_version: 'v2',
      per_leaf: [
        { leaf: 'Integer', verdict: 'missed', evidence: '' },
        { leaf: 'HTML', verdict: 'missed' },
      ],
      dup_pairs: [],
    }
    const out = parseJudgeVerdicts(result, { totalScenarios: 1 })
    expect(out.recall).toBe(0)
    expect(out.perLeaf).toHaveLength(2)
  })

  it('leaves valid covered verdicts (non-empty evidence) unaffected', () => {
    const result = {
      rubric_version: 'v2',
      per_leaf: [
        { leaf: 'Integer', verdict: 'covered', evidence: 'Sort integer metric' },
        { leaf: 'HTML', verdict: 'covered', evidence: 'HTML metric sort scenario' },
      ],
      dup_pairs: [],
    }
    const out = parseJudgeVerdicts(result, { totalScenarios: 2 })
    expect(out.recall).toBe(1)
    expect(out.perLeaf).toHaveLength(2)
  })
})

describe('fillRubric', () => {
  it('fills golden_leaves, artifact_content, dup_candidates, and repeated_branches placeholders', () => {
    const template = 'LEAVES: {{golden_leaves}}\nPLAN: {{artifact_content}}\nDUPS: {{dup_candidates}}\nREPEATED_BRANCHES: {{repeated_branches}}'
    const filled = fillRubric(template, {
      goldenLeaves: ['Integer', 'HTML'],
      planMarkdown: '* <P1> Sort integer metric',
      dupCandidates: [{ a: 'A', b: 'B', ratio: 0.8 }],
      repeatedBranches: ['metric data type', 'multi form'],
    })
    expect(filled).toContain('Integer')
    expect(filled).toContain('* <P1> Sort integer metric')
    expect(filled).toContain('"ratio":0.8')
    expect(filled).toContain('REPEATED_BRANCHES: ["metric data type","multi form"]')
    expect(filled).not.toContain('{{golden_leaves}}')
    expect(filled).not.toContain('{{artifact_content}}')
    expect(filled).not.toContain('{{dup_candidates}}')
    expect(filled).not.toContain('{{repeated_branches}}')
  })

  it('defaults repeated_branches to [] when the caller omits it (replay path, RD-Q2)', () => {
    const filled = fillRubric('R: {{repeated_branches}}', { goldenLeaves: [], planMarkdown: '', dupCandidates: [] })
    expect(filled).toBe('R: []')
  })

  // Fix round 1 finding 5: a placeholder surviving the fill (typo'd rubric token,
  // duplicated token, future rubric edit without a matching replace) must throw
  // with the placeholder name — never reach the judge unfilled.
  it('throws with the placeholder name when any {{placeholder}} survives the fill (finding 5)', () => {
    expect(() => fillRubric('X: {{golden_leaves}} Y: {{unknown_token}}', {
      goldenLeaves: [], planMarkdown: '', dupCandidates: [],
    })).toThrow(/GOLDEN_ORACLE_UNFILLED_PLACEHOLDER.*\{\{unknown_token\}\}/)
  })
})

describe('extractScenariosForDupGate', () => {
  it('extracts {title, block} pairs from <P\\d+>-tagged plan lines', () => {
    const plan = [
      '        * <P1> Sort metric ascending on column axis',
      '        * <P2> Ascending metric sort on the column axis',
      'not a scenario line',
    ].join('\n')
    const scenarios = extractScenariosForDupGate(plan)
    expect(scenarios).toEqual([
      { title: 'Sort metric ascending on column axis', block: 'Sort metric ascending on column axis' },
      { title: 'Ascending metric sort on the column axis', block: 'Ascending metric sort on the column axis' },
    ])
  })
})

describe('buildRecallManifest', () => {
  let runDir
  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('writes a schema-2 manifest carrying judge_model_id + rubric_version, prefiltered dup pairs, and general-purpose agentName', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-'))
    const planMarkdown = [
      '        * <P1> Sort metric ascending on column axis',
      '        * <P2> Ascending metric sort on the column axis',
      '        * <P3> Delete a saved view',
    ].join('\n')

    const { manifestPath, outputPath, dispatchReceiptPath } = await buildRecallManifest({
      goldenLeaves: ['Integer', 'HTML'],
      planMarkdown,
      runDir,
      rubricVersion: 'v2',
      judgeModel: 'claude-test-model',
    })

    expect(manifestPath).toBe(join(runDir, 'eval', 'golden_oracle_recall_manifest.json'))
    expect(outputPath).toBe(join(runDir, 'eval', 'golden_oracle_recall_result.json'))
    expect(dispatchReceiptPath).toBe(join(runDir, 'eval', 'golden_oracle_recall_dispatch_receipt.json'))

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.schema_version).toBe(2)
    expect(manifest.judge_model_id).toBe('claude-test-model')
    expect(manifest.rubric_version).toBe('v2')
    expect(manifest.dispatch_receipt_path).toBe(dispatchReceiptPath)
    // exactly one request, with a stable request id — Task 4 (design §5.2)
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].request_id).toBe('recall-main')
    expect(manifest.requests[0].openclaw.agentName).toBe('general-purpose')
    expect(manifest.requests[0].openclaw.args.output_file).toBe(outputPath)
    // Rubric filled with the overlapRatio-prefiltered duplicate candidate pair
    expect(manifest.requests[0].openclaw.args.task).toContain('Sort metric ascending on column axis')
    expect(manifest.requests[0].openclaw.args.task).toContain('"a":"Sort metric ascending on column axis"')
    expect(manifest.requests[0].openclaw.args.task).not.toContain('Delete a saved view","b"')
  })
})
