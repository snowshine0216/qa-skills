import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatStructuredHalt, runValidations, assertValidation, safeReadTask, safeReadFeatureId, writeRoundFeedbackArtifact } from '../../lib/postValidate/validationRunner.mjs'
import { archiveFailedRoundOutputs } from '../../lib/postValidate/roundArchival.mjs'
import {
  writeValidatorFeedbackArtifact,
  writeHaltArtifact,
  writePostValidationRecord,
} from '../../lib/postValidate/validationArtifacts.mjs'
import { loadPendingRefactorRepair, prepareRefactorOnlyRepair } from '../../lib/reviewLoop/refactorRepairPaths.mjs'
import { reviewRoundPaths } from '../../lib/reviewLoop/reviewRoundPaths.mjs'

describe('formatStructuredHalt (QPO-14)', () => {
  it('emits HALT_REASON + PHASE first, plus optional EXPECTED_* + NEXT_ACTION lines', () => {
    const out = formatStructuredHalt({
      phaseId: 'phase4a',
      reason: 'validation-failed',
      expectedInput: 'drafts/qa_plan_phase3_r1.md',
      expectedOutput: 'drafts/qa_plan_phase4a_r1.md (subcategory-first draft)',
      nextAction: 'Address the listed validator failures and run with --resume.',
      failures: ['phase4a subcategory draft: bullet metadata not a table', 'phase4a draft: implementation token at leaf'],
    })
    expect(out).toMatch(/^HALT_REASON: validation-failed/)
    expect(out).toContain('PHASE: phase4a')
    expect(out).toContain('EXPECTED_INPUT: drafts/qa_plan_phase3_r1.md')
    expect(out).toContain('EXPECTED_OUTPUT: drafts/qa_plan_phase4a_r1.md (subcategory-first draft)')
    expect(out).toContain('NEXT_ACTION: Address the listed validator failures and run with --resume.')
    expect(out).toContain('VALIDATOR_FAILURES:')
    expect(out).toContain('  - phase4a subcategory draft: bullet metadata not a table')
    expect(out).toContain('  - phase4a draft: implementation token at leaf')
  })

  it('skips optional lines when undefined', () => {
    const out = formatStructuredHalt({ phaseId: 'phase5a', reason: 'phase5a-no-diff' })
    expect(out).toContain('HALT_REASON: phase5a-no-diff')
    expect(out).toContain('PHASE: phase5a')
    expect(out).not.toContain('EXPECTED_INPUT')
    expect(out).not.toContain('NEXT_ACTION')
    expect(out).not.toContain('VALIDATOR_FAILURES')
  })

  it('uses safe defaults when inputs are missing', () => {
    const out = formatStructuredHalt({})
    expect(out).toContain('HALT_REASON: unknown')
    expect(out).toContain('PHASE: unknown')
  })
})

describe('runValidations on failure (QPO-13)', () => {
  function makeRunDir() {
    const dir = mkdtempSync(join(tmpdir(), 'qpo-runvalidations-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    mkdirSync(join(dir, 'drafts'), { recursive: true })
    writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'BCED-4819' }))
    return dir
  }

  it('writes validator_feedback_<phase>_<featureId>.md + halt_<phase>.md and throws a structured halt error', async () => {
    const runDir = makeRunDir()
    try {
      const checks = [
        { label: 'phase4a subcategory draft', result: { ok: false, failures: ['block missing scenario layer', 'orphan subcategory'] } },
        { label: 'phase4a executable steps', result: { ok: false, failures: ['camelCase token at leaf'] } },
      ]
      let thrownMessage = ''
      try {
        await runValidations('phase4a', runDir, checks)
      } catch (err) {
        thrownMessage = err.message
      }
      expect(thrownMessage).toContain('HALT_REASON: validation-failed')
      expect(thrownMessage).toContain('PHASE: phase4a')
      expect(thrownMessage).toContain('NEXT_ACTION:')
      expect(thrownMessage).toContain('validator_feedback_phase4a_BCED-4819.md')
      expect(thrownMessage).toContain('phase4a subcategory draft: block missing scenario layer')
      expect(thrownMessage).toContain('phase4a executable steps: camelCase token at leaf')

      const feedbackPath = join(runDir, 'context', 'validator_feedback_phase4a_BCED-4819.md')
      expect(existsSync(feedbackPath)).toBe(true)
      const feedback = readFileSync(feedbackPath, 'utf8')
      expect(feedback).toContain('# Validator feedback — phase4a (BCED-4819)')
      expect(feedback).toContain('- phase4a subcategory draft: block missing scenario layer')

      const haltPath = join(runDir, 'halt_phase4a.md')
      expect(existsSync(haltPath)).toBe(true)
      const halt = readFileSync(haltPath, 'utf8')
      expect(halt).toContain('HALT_REASON: validation-failed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('returns silently when every check passes (no halt artifacts emitted)', async () => {
    const runDir = makeRunDir()
    try {
      await runValidations('phase4b', runDir, [
        { label: 'phase4b ok', result: { ok: true, failures: [] } },
      ])
      expect(existsSync(join(runDir, 'context', 'validator_feedback_phase4b_BCED-4819.md'))).toBe(false)
      expect(existsSync(join(runDir, 'halt_phase4b.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('keeps a passing repair pending until phase finalization commits', async () => {
    const runDir = makeRunDir()
    try {
      const paths = reviewRoundPaths({ phaseId: 'phase5a', featureId: 'BCED-4819', runDir, round: 1 })
      for (const path of Object.values(paths)) writeFileSync(path, path)
      await prepareRefactorOnlyRepair({
        phaseId: 'phase5a', runDir, outputFiles: Object.values(paths),
        findings: [{ id: 'rvw_1', owner: 'phase5a-refactor', label: 'draft', failure: 'bad' }],
      })

      await runValidations('phase5a', runDir, [{ label: 'fixed', result: { ok: true, failures: [] } }], {
        failedOutputFiles: Object.values(paths),
      })

      await expect(loadPendingRefactorRepair({ phaseId: 'phase5a', runDir, round: 1 }))
        .resolves.toMatchObject({ status: 'pending' })
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('preserves reviewer analysis and archives only refactor-owned outputs for two bounded repairs', async () => {
    const runDir = makeRunDir()
    try {
      const reviewOutput = join(runDir, 'phase5a_review_output_r1.md')
      const refactorOutput = join(runDir, 'phase5a_refactor_output_r1.md')
      const reviewNotes = join(runDir, 'context', 'review_notes_BCED-4819_phase5a_r1.md')
      const reviewDelta = join(runDir, 'context', 'review_delta_BCED-4819_phase5a_r1.md')
      const draft = join(runDir, 'drafts', 'qa_plan_phase5a_r1.md')
      const preservationAudit = join(runDir, 'coverage_preservation_audit_phase5a_r1.json')
      const allOutputs = [reviewOutput, refactorOutput, reviewNotes, reviewDelta, draft, preservationAudit]
      const writeRefactorOutputs = () => {
        writeFileSync(refactorOutput, 'refactor summary')
        writeFileSync(draft, 'bad draft')
        writeFileSync(preservationAudit, '{}')
      }
      writeFileSync(reviewOutput, 'review summary')
      writeFileSync(reviewNotes, 'review notes')
      writeFileSync(reviewDelta, 'review delta')
      const checks = [{
        label: 'phase5a executable steps',
        owner: 'phase5a-refactor',
        result: { ok: false, failures: ['missing observable oracle'] },
      }]

      writeRefactorOutputs()
      await expect(runValidations('phase5a', runDir, checks, { failedOutputFiles: allOutputs }))
        .rejects.toThrow(/HALT_REASON: refactor-repair-required/)
      expect(readFileSync(reviewOutput, 'utf8')).toBe('review summary')
      expect(readFileSync(reviewNotes, 'utf8')).toBe('review notes')
      expect(readFileSync(reviewDelta, 'utf8')).toBe('review delta')
      expect(existsSync(refactorOutput)).toBe(false)
      expect(existsSync(draft)).toBe(false)

      writeRefactorOutputs()
      await expect(runValidations('phase5a', runDir, checks, { failedOutputFiles: allOutputs }))
        .rejects.toThrow(/HALT_REASON: refactor-repair-required/)
      const repairState = JSON.parse(readFileSync(join(runDir, 'eval', 'phase5a_refactor_repairs_r1.json'), 'utf8'))
      expect(repairState.attempts).toHaveLength(2)
      expect(repairState.reviewer_artifacts.every((row) => row.sha256)).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('archives the whole round after the second refactor-only repair fails', async () => {
    const runDir = makeRunDir()
    try {
      const reviewOutput = join(runDir, 'phase5b_review_output_r3.md')
      const refactorOutput = join(runDir, 'phase5b_refactor_output_r3.md')
      const reviewNotes = join(runDir, 'context', 'checkpoint_audit_BCED-4819_phase5b_r3.md')
      const reviewDelta = join(runDir, 'context', 'checkpoint_delta_BCED-4819_phase5b_r3.md')
      const draft = join(runDir, 'drafts', 'qa_plan_phase5b_r3.md')
      const outputs = [reviewOutput, refactorOutput, reviewNotes, reviewDelta, draft]
      const writeAll = () => outputs.forEach((output) => writeFileSync(output, output.includes('review_output') || output.includes('checkpoint_') ? 'review' : 'refactor'))
      const checks = (failure) => [{
        label: 'phase5b executable steps',
        owner: 'phase5b-refactor',
        result: { ok: false, failures: [failure] },
      }]

      writeAll()
      await expect(runValidations('phase5b', runDir, checks('initial draft failure'), { failedOutputFiles: outputs })).rejects.toThrow(/refactor-repair-required/)
      writeFileSync(refactorOutput, 'repair 1')
      writeFileSync(draft, 'repair 1 draft')
      await expect(runValidations('phase5b', runDir, checks('repair one failure'), { failedOutputFiles: outputs })).rejects.toThrow(/refactor-repair-required/)
      writeFileSync(refactorOutput, 'repair 2')
      writeFileSync(draft, 'repair 2 draft')
      await expect(runValidations('phase5b', runDir, checks('repair two failure'), { failedOutputFiles: outputs })).rejects.toThrow(/HALT_REASON: validation-failed/)

      expect(existsSync(reviewOutput)).toBe(false)
      expect(existsSync(reviewNotes)).toBe(false)
      expect(existsSync(reviewDelta)).toBe(false)
      const roundFeedback = readFileSync(join(runDir, 'context', 'phase5b_round_feedback.md'), 'utf8')
      expect(roundFeedback).toContain('initial draft failure')
      expect(roundFeedback).toContain('repair one failure')
      expect(roundFeedback).toContain('repair two failure')
      const repairState = JSON.parse(readFileSync(join(runDir, 'eval', 'phase5b_refactor_repairs_r3.json'), 'utf8'))
      expect(repairState.status).toBe('exhausted')
      expect(repairState.attempts).toHaveLength(2)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('halts round 5 after two repairs without archiving reviewer analysis or suggesting round 6', async () => {
    const runDir = makeRunDir()
    try {
      const outputs = [
        join(runDir, 'phase5a_review_output_r5.md'),
        join(runDir, 'phase5a_refactor_output_r5.md'),
        join(runDir, 'context', 'review_notes_BCED-4819_phase5a_r5.md'),
        join(runDir, 'context', 'review_delta_BCED-4819_phase5a_r5.md'),
        join(runDir, 'drafts', 'qa_plan_phase5a_r5.md'),
      ]
      const writeRound = () => outputs.forEach((path) => writeFileSync(path,
        path.includes('review_output') || path.includes('review_notes') || path.includes('review_delta') ? 'review' : 'refactor'))
      const checks = [{
        label: 'phase5a executable steps', owner: 'phase5a-refactor',
        result: { ok: false, failures: ['missing oracle'] },
      }]

      writeRound()
      await expect(runValidations('phase5a', runDir, checks, { failedOutputFiles: outputs })).rejects.toThrow(/refactor-repair-required/)
      writeFileSync(outputs[1], 'repair one'); writeFileSync(outputs[4], 'repair one draft')
      await expect(runValidations('phase5a', runDir, checks, { failedOutputFiles: outputs })).rejects.toThrow(/refactor-repair-required/)
      writeFileSync(outputs[1], 'repair two'); writeFileSync(outputs[4], 'repair two draft')
      await expect(runValidations('phase5a', runDir, checks, { failedOutputFiles: outputs, haltReviewerFailures: true }))
        .rejects.toThrow(/HALT_REASON: review-round-exhausted[\s\S]*sixth reviewer round is forbidden/)

      expect(existsSync(outputs[0])).toBe(true)
      expect(existsSync(outputs[2])).toBe(true)
      expect(readFileSync(join(runDir, 'halt_phase5a.md'), 'utf8')).not.toContain('--resume will re-spawn')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// Batch-8: focused coverage for the internal helpers that were previously only
// exercised indirectly through runValidations — none had a direct unit test
// before this extraction (moved to postValidate/validationRunner.mjs).
describe('assertValidation', () => {
  it('throws with the label and joined failures on a failing result', () => {
    expect(() => assertValidation({ ok: false, failures: ['a', 'b'] }, 'my check'))
      .toThrow('my check validation failed: a; b')
  })

  it('does not throw and logs advisory warnings when appended to an advisoryContext', () => {
    const run = { advisories: [] }
    expect(() => assertValidation(
      { ok: true, warnings: ['heads up'] },
      'my check',
      { run, phaseId: 'phase3' },
    )).not.toThrow()
  })
})

describe('safeReadTask / safeReadFeatureId', () => {
  it('returns the parsed task.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qpo-safereadtask-'))
    try {
      writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'BCED-1234' }))
      await expect(safeReadTask(dir)).resolves.toEqual({ feature_id: 'BCED-1234' })
      await expect(safeReadFeatureId(dir)).resolves.toBe('BCED-1234')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('degrades to null / empty string when task.json is missing or malformed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qpo-safereadtask-missing-'))
    try {
      await expect(safeReadTask(dir)).resolves.toBeNull()
      await expect(safeReadFeatureId(dir)).resolves.toBe('')
      writeFileSync(join(dir, 'task.json'), '{not json')
      await expect(safeReadTask(dir)).resolves.toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('archiveFailedRoundOutputs', () => {
  it('renames each existing output file to a .rejected-<timestamp> sibling', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qpo-archive-'))
    try {
      const outputFile = join(dir, 'phase4a_output_r1.md')
      writeFileSync(outputFile, 'agent output')
      const archived = await archiveFailedRoundOutputs([outputFile, join(dir, 'missing.md')], '20260101_000000Z')
      expect(archived).toEqual([`${outputFile}.rejected-20260101_000000Z`])
      expect(existsSync(outputFile)).toBe(false)
      expect(existsSync(`${outputFile}.rejected-20260101_000000Z`)).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('is a no-op over an empty file list', async () => {
    await expect(archiveFailedRoundOutputs([], 'ts')).resolves.toEqual([])
  })
})

describe('writeRoundFeedbackArtifact / writeValidatorFeedbackArtifact / writeHaltArtifact', () => {
  it('each write their artifact under the expected path with the failures listed', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-artifacts-'))
    try {
      const roundPath = await writeRoundFeedbackArtifact({ runDir, phaseId: 'phase4a', failures: ['f1'] })
      expect(roundPath).toBe(join(runDir, 'context', 'phase4a_round_feedback.md'))
      expect(readFileSync(roundPath, 'utf8')).toContain('- f1')

      const validatorPath = await writeValidatorFeedbackArtifact({ runDir, phaseId: 'phase4a', featureId: 'BCED-1', failures: ['f2'] })
      expect(validatorPath).toBe(join(runDir, 'context', 'validator_feedback_phase4a_BCED-1.md'))
      expect(readFileSync(validatorPath, 'utf8')).toContain('- f2')

      const validatorPathNoFeature = await writeValidatorFeedbackArtifact({ runDir, phaseId: 'phase4a', featureId: '', failures: [] })
      expect(validatorPathNoFeature).toBe(join(runDir, 'context', 'validator_feedback_phase4a_unknown.md'))

      const haltPath = await writeHaltArtifact({ runDir, phaseId: 'phase4a', structuredHalt: 'HALT_REASON: x' })
      expect(haltPath).toBe(join(runDir, 'halt_phase4a.md'))
      expect(readFileSync(haltPath, 'utf8')).toContain('HALT_REASON: x')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('writePostValidationRecord', () => {
  it('writes ok=true when every validator passed, ok=false otherwise', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-record-'))
    try {
      await writePostValidationRecord(runDir, 'phase4a', [{ name: 'a', ok: true, failures: [] }])
      const recorded = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(recorded.ok).toBe(true)

      await writePostValidationRecord(runDir, 'phase4a', [{ name: 'a', ok: false, failures: ['x'] }])
      const recordedFail = JSON.parse(readFileSync(join(runDir, 'eval', 'phase4a_post_validation.json'), 'utf8'))
      expect(recordedFail.ok).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
