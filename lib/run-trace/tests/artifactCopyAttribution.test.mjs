import { describe, expect, it } from 'vitest'
import {
  isCopyOfPriorOutput,
  isStagedOrSnapshotCopy,
} from '../artifactCopyAttribution.mjs'

const PHASE1_DIFF = {
  path: '/runs/r1/context/github_diff_BCVE-8232.md',
  relPath: 'context/github_diff_BCVE-8232.md',
  sha256: 'a15a655f0c8ced19bbd742e3f4b41b40201ed026a46c15b00e09494b9cec343f',
}

describe('isStagedOrSnapshotCopy', () => {
  it('recognises wiki-compile working copies and v5 snapshot clones', () => {
    expect(isStagedOrSnapshotCopy('.staging/wiki/qa-plan-orchestrator/BCVE-8232/context/github_diff_BCVE-8232.md')).toBe(true)
    expect(isStagedOrSnapshotCopy('sources/context/github_diff_BCVE-8232.md')).toBe(true)
    expect(isStagedOrSnapshotCopy('context/github_diff_BCVE-8232.md')).toBe(false)
    expect(isStagedOrSnapshotCopy('qa_plan_final.md')).toBe(false)
  })
})

describe('isCopyOfPriorOutput', () => {
  it('treats a wiki-staging clone of Phase 1 github_diff as a copy, not a Phase 7 output', () => {
    expect(isCopyOfPriorOutput({
      path: '/runs/r1/.staging/wiki/qa-plan-orchestrator/BCVE-8232/context/github_diff_BCVE-8232.md',
      relPath: '.staging/wiki/qa-plan-orchestrator/BCVE-8232/context/github_diff_BCVE-8232.md',
      sha256: PHASE1_DIFF.sha256,
      priorOutputs: [PHASE1_DIFF],
    })).toBe(true)
  })

  it('treats a live-snapshot clone under sources/ as a copy', () => {
    expect(isCopyOfPriorOutput({
      path: '/runs/r1/sources/context/github_diff_BCVE-8232.md',
      relPath: 'sources/context/github_diff_BCVE-8232.md',
      sha256: null,
      priorOutputs: [PHASE1_DIFF],
    })).toBe(true)
  })

  it('keeps a same-hash file at a different basename as a real output when it is not a staging path', () => {
    expect(isCopyOfPriorOutput({
      path: '/runs/r1/qa_plan_final.md',
      relPath: 'qa_plan_final.md',
      sha256: PHASE1_DIFF.sha256,
      priorOutputs: [PHASE1_DIFF],
    })).toBe(false)
  })

  it('keeps wiki compile’s own llm output', () => {
    expect(isCopyOfPriorOutput({
      path: '/runs/r1/.staging/wiki/qa-plan-orchestrator/BCVE-8232/llm_compile_output.md',
      relPath: '.staging/wiki/qa-plan-orchestrator/BCVE-8232/llm_compile_output.md',
      sha256: 'abc123',
      priorOutputs: [PHASE1_DIFF],
    })).toBe(false)
  })
})
