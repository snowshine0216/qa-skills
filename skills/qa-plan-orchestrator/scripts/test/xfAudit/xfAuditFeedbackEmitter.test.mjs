// skills/qa-plan-orchestrator/scripts/test/xfAuditFeedbackEmitter.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { composeFeedbackRows } from '../../lib/xfAudit/xfReconciliation.mjs'
import { emitFeedbackRows } from '../../lib/runPhase5bReconciliation.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'qpo-fb-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('composeFeedbackRows (AC-FEEDBACK-2)', () => {
  it('produces one JSON line per overridden pattern with the four required fields in order', () => {
    const lines = composeFeedbackRows([
      { pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'reason1' },
      { pattern_id: 'bar', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'no reason given' },
    ])
    expect(lines).toEqual([
      '{"pattern_id":"foo","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"reason1"}',
      '{"pattern_id":"bar","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"no reason given"}',
    ])
  })

  it('empty input → empty array', () => {
    expect(composeFeedbackRows([])).toEqual([])
  })
})

describe('emitFeedbackRows (AC-FEEDBACK-1, AC-FEEDBACK-3..5)', () => {
  it('AC-FEEDBACK-4 (zero-override no-op): does NOT create file when input empty', async () => {
    const featureKey = 'TEST-1'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    await emitFeedbackRows([], outputDir)
    expect(existsSync(join(outputDir, 'xf_audit_feedback.jsonl'))).toBe(false)
  })

  it('AC-FEEDBACK-1 + AC-FEEDBACK-2: writes lines to the correct path', async () => {
    const featureKey = 'TEST-2'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    mkdirSync(outputDir, { recursive: true })
    await emitFeedbackRows([
      { pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' },
    ], outputDir)
    const path = join(outputDir, 'xf_audit_feedback.jsonl')
    expect(existsSync(path)).toBe(true)
    const content = readFileSync(path, 'utf8')
    expect(content).toBe('{"pattern_id":"foo","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r1"}\n')
  })

  it('AC-FEEDBACK-3 (dedup): re-running on the same pattern_id does not duplicate the row', async () => {
    const featureKey = 'TEST-3'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    mkdirSync(outputDir, { recursive: true })
    const rows = [
      { pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' },
    ]
    await emitFeedbackRows(rows, outputDir)
    await emitFeedbackRows(rows, outputDir)
    const content = readFileSync(join(outputDir, 'xf_audit_feedback.jsonl'), 'utf8')
    expect(content.split('\n').filter(Boolean).length).toBe(1)
  })

  it('appends a new row for a different pattern_id without disturbing existing rows', async () => {
    const featureKey = 'TEST-4'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    mkdirSync(outputDir, { recursive: true })
    await emitFeedbackRows([{ pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' }], outputDir)
    await emitFeedbackRows([{ pattern_id: 'bar', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r2' }], outputDir)
    const content = readFileSync(join(outputDir, 'xf_audit_feedback.jsonl'), 'utf8')
    const lines = content.split('\n').filter(Boolean)
    expect(lines.length).toBe(2)
    expect(JSON.parse(lines[0]).pattern_id).toBe('foo')
    expect(JSON.parse(lines[1]).pattern_id).toBe('bar')
  })

  it('creates the output directory if it does not exist', async () => {
    const featureKey = 'TEST-5'
    const outputDir = join(dir, 'output', 'qa-plan-orchestrator', featureKey)
    // Do NOT pre-create the dir.
    await emitFeedbackRows([{ pattern_id: 'foo', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1' }], outputDir)
    expect(existsSync(join(outputDir, 'xf_audit_feedback.jsonl'))).toBe(true)
  })
})
