import { describe, it, expect, afterEach } from 'vitest'
import { rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { makeTaskTmpRunDir, makeReviewTmpRunDir } from './promptRunDirs.mjs'

let toCleanup = []
afterEach(() => {
  while (toCleanup.length) rmSync(toCleanup.pop(), { recursive: true, force: true })
})

describe('promptRunDirs fixtures', () => {
  it('makeTaskTmpRunDir creates context/artifact_lookup + task.json with feature_id', () => {
    const dir = makeTaskTmpRunDir('FEAT1')
    toCleanup.push(dir)
    expect(existsSync(join(dir, 'context', 'artifact_lookup_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'task.json'))).toBe(true)
  })

  it('makeReviewTmpRunDir creates phase5a/phase5b prerequisites', () => {
    const dir = makeReviewTmpRunDir('FEAT1')
    toCleanup.push(dir)
    expect(existsSync(join(dir, 'context', 'artifact_lookup_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'context', 'review_notes_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'context', 'review_delta_FEAT1.md'))).toBe(true)
    expect(existsSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'))).toBe(true)
    expect(existsSync(join(dir, 'drafts', 'qa_plan_phase5a_r1.md'))).toBe(true)
  })
})
