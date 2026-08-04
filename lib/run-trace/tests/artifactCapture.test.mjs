import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
})
