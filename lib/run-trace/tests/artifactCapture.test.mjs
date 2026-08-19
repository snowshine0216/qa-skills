import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beginArtifactCapture, captureArtifactOutputs } from '../artifactCapture.mjs'

const roots = []
const sandbox = () => {
  const root = mkdtempSync(join(tmpdir(), 'artifact-capture-'))
  roots.push(root)
  return root
}
const rows = (runDir) => readFileSync(join(runDir, 'trace.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((row) => row.kind === 'io')
const outsFor = (runDir, stage) => rows(runDir)
  .filter((row) => row.stage === stage && row.direction === 'out').map((row) => row.path)
const insFor = (runDir, stage) => rows(runDir)
  .filter((row) => row.stage === stage && row.direction === 'in').map((row) => row.path)
const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex')
const DIFF_BYTES = '# github_diff BCVE-8232\n'
const DIFF_NAME = 'github_diff_BCVE-8232.md'

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('run-wide producer output capture', () => {
  it('declares every new or changed nested artifact and ignores untouched inputs', async () => {
    const runDir = sandbox()
    const unchanged = join(runDir, 'context', 'input.md')
    const changed = join(runDir, 'task.json')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(unchanged, 'input')
    writeFileSync(changed, '{}')
    await beginArtifactCapture(runDir, 'phase4a')
    writeFileSync(changed, '{"phase":"phase4a"}')
    const generated = join(runDir, 'drafts', 'qa_plan_phase4a_r1.md')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(generated, '# draft')

    await captureArtifactOutputs(runDir, { stage: 'phase4a', attempt: 1 })

    const outputRows = rows(runDir)
    expect(outputRows.map((row) => row.path)).toEqual(expect.arrayContaining([changed, generated]))
    expect(outputRows.map((row) => row.path)).not.toContain(unchanged)
    expect(outputRows.every((row) => row.direction === 'out' && row.declared === true)).toBe(true)
  })

  it('preserves the first snapshot across a subagent pause and removes it after close', async () => {
    const runDir = sandbox()
    await beginArtifactCapture(runDir, 'phase7')
    const generated = join(runDir, 'qa_plan_final.xmindmark')
    writeFileSync(generated, 'mindmap')
    const snapshotPath = await beginArtifactCapture(runDir, 'phase7')

    await captureArtifactOutputs(runDir, { stage: 'phase7', attempt: 1 })

    expect(rows(runDir).some((row) => row.path === generated)).toBe(true)
    expect(existsSync(snapshotPath)).toBe(false)
  })

  it('does not capture a wiki-staging clone as a phase7 out', async () => {
    const runDir = sandbox()
    const original = join(runDir, 'context', DIFF_NAME)
    await beginArtifactCapture(runDir, 'phase1')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(original, DIFF_BYTES)
    await captureArtifactOutputs(runDir, { stage: 'phase1', attempt: 1 })

    expect(rows(runDir).find((row) => row.path === original)).toMatchObject({
      stage: 'phase1', direction: 'out', sha256: sha256Of(DIFF_BYTES),
    })

    await beginArtifactCapture(runDir, 'phase7')
    const stagingDir = join(runDir, '.staging', 'wiki', 'qa-plan-orchestrator', 'BCVE-8232', 'context')
    const stagingDiff = join(stagingDir, DIFF_NAME)
    mkdirSync(stagingDir, { recursive: true })
    writeFileSync(stagingDiff, DIFF_BYTES)
    const finalPlan = join(runDir, 'qa_plan_final.md')
    writeFileSync(finalPlan, '# final plan')
    await captureArtifactOutputs(runDir, { stage: 'phase7', attempt: 1 })

    const phase7Paths = outsFor(runDir, 'phase7')
    expect(phase7Paths).toContain(finalPlan)
    expect(phase7Paths).not.toContain(stagingDiff)
    expect(insFor(runDir, 'phase7')).toContain(stagingDiff)
  })

  it('does not capture a sources/ snapshot clone as a later-stage out', async () => {
    const runDir = sandbox()
    const original = join(runDir, 'context', DIFF_NAME)
    await beginArtifactCapture(runDir, 'phase1')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(original, DIFF_BYTES)
    await captureArtifactOutputs(runDir, { stage: 'phase1', attempt: 1 })

    await beginArtifactCapture(runDir, 'phase_v5_analyze')
    const snapshotDir = join(runDir, 'sources', 'context')
    const snapshotDiff = join(snapshotDir, DIFF_NAME)
    mkdirSync(snapshotDir, { recursive: true })
    writeFileSync(snapshotDiff, DIFF_BYTES)
    const unique = join(runDir, 'sources', 'analysis_notes.md')
    writeFileSync(unique, '# unique analysis')
    await captureArtifactOutputs(runDir, { stage: 'phase_v5_analyze', attempt: 1 })

    const laterPaths = outsFor(runDir, 'phase_v5_analyze')
    expect(laterPaths).toContain(unique)
    expect(laterPaths).not.toContain(snapshotDiff)
    expect(insFor(runDir, 'phase_v5_analyze')).toContain(snapshotDiff)
  })

  it.each([
    'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4a',
    'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7',
    'init', 'dependency_classification', 'profile_collection', 'test_plan', 'review',
    'user_plan_approval', 'object_creation', 'execution', 'knowledge_save', 'final_report',
    'repro_report', 'suggestion_generation', 'github_issues',
  ])('applies the same zero-unclassified capture rule to %s', async (stage) => {
    const runDir = sandbox()
    await beginArtifactCapture(runDir, stage)
    const generated = join(runDir, 'outputs', `${stage}.artifact`)
    mkdirSync(join(runDir, 'outputs'), { recursive: true })
    writeFileSync(generated, stage)
    await captureArtifactOutputs(runDir, { stage, attempt: 1 })
    expect(rows(runDir).find((row) => row.path === generated)).toMatchObject({
      stage, direction: 'out', declared: true, present: true,
    })
  })

  it('warns when prior io outputs cannot be read and still finishes capture', async () => {
    const runDir = sandbox()
    mkdirSync(join(runDir, 'trace.jsonl'))
    const snapshotPath = await beginArtifactCapture(runDir, 'phase7')
    const later = join(runDir, 'qa_plan_final.md')
    writeFileSync(later, '# final plan')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await captureArtifactOutputs(runDir, { stage: 'phase7', attempt: 1 })
      expect(log.mock.calls.flat().join('\n')).toContain('prior io outputs unread')
      expect(existsSync(snapshotPath)).toBe(false)
    } finally {
      log.mockRestore()
    }
  })

  it('does not warn when trace.jsonl is missing', async () => {
    const runDir = sandbox()
    await beginArtifactCapture(runDir, 'phase7')
    const later = join(runDir, 'qa_plan_final.md')
    writeFileSync(later, '# final plan')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await captureArtifactOutputs(runDir, { stage: 'phase7', attempt: 1 })
      expect(log.mock.calls.flat().join('\n')).not.toContain('prior io outputs unread')
      expect(outsFor(runDir, 'phase7')).toContain(later)
    } finally {
      log.mockRestore()
    }
  })

  it('still declares later files when one changed path cannot be hashed', async () => {
    const runDir = sandbox()
    await beginArtifactCapture(runDir, 'phase4a')
    const blocked = join(runDir, 'blocked.bin')
    const later = join(runDir, 'later.md')
    writeFileSync(blocked, 'secret')
    writeFileSync(later, 'ok')
    chmodSync(blocked, 0)
    const unreadable = (() => {
      try { readFileSync(blocked); return false } catch { return true }
    })()
    try {
      if (!unreadable) return
      await captureArtifactOutputs(runDir, { stage: 'phase4a', attempt: 1 })
      expect(outsFor(runDir, 'phase4a')).toContain(later)
    } finally {
      chmodSync(blocked, 0o644)
    }
  })
})
