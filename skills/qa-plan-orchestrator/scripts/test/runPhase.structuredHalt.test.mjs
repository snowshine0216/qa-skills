import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatStructuredHalt, runValidations } from '../lib/runPhase.mjs'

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
})
