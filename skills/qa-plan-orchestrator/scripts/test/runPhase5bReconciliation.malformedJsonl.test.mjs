// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.malformedJsonl.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitFeedbackRows } from '../lib/runPhase5bReconciliation.mjs'

let workdir, outputDir
beforeEach(() => {
  workdir = mkdtempSync(join(tmpdir(), 'malformed-jsonl-'))
  outputDir = join(workdir, 'output', 'qa-plan-orchestrator', 'TEST-MJ-1')
  mkdirSync(outputDir, { recursive: true })
})
afterEach(() => { rmSync(workdir, { recursive: true, force: true }) })

describe('emitFeedbackRows — malformed jsonl line handling (AC-B-1..5)', () => {
  it('AC-B-2, AC-B-3: warns once per run with count + first offending line; no double-append', async () => {
    const feedbackPath = join(outputDir, 'xf_audit_feedback.jsonl')
    // Two valid rows with a malformed line wedged between them.
    writeFileSync(feedbackPath,
      '{"pattern_id":"alpha","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r1"}\n' +
      '{not json}\n' +
      '{"pattern_id":"beta","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r2"}\n'
    )
    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      const result = await emitFeedbackRows([
        { pattern_id: 'alpha', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1-new' },
        { pattern_id: 'gamma', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r-new' },
      ], outputDir)
      // alpha is deduped (already in file); gamma is appended.
      expect(result.appended).toBe(1)
      expect(result.skipped).toBe(1)
      // Exactly one warn line about the malformed line.
      const malformedWarns = warnings.filter(w => /skipped 1 malformed/i.test(w))
      expect(malformedWarns.length).toBe(1)
      expect(malformedWarns[0]).toMatch(/first at line 2/)
    } finally { console.warn = origWarn }
    // Malformed line stays in place.
    const content = readFileSync(feedbackPath, 'utf8')
    expect(content).toContain('{not json}')
  })

  it('AC-B-2: no warn when jsonl is clean', async () => {
    const feedbackPath = join(outputDir, 'xf_audit_feedback.jsonl')
    writeFileSync(feedbackPath,
      '{"pattern_id":"alpha","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r1"}\n'
    )
    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      await emitFeedbackRows([
        { pattern_id: 'beta', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r2' },
      ], outputDir)
    } finally { console.warn = origWarn }
    expect(warnings.filter(w => /malformed/i.test(w))).toEqual([])
  })
})
