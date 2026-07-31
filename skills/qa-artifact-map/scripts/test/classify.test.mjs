// skills/qa-artifact-map/scripts/test/classify.test.mjs
import { describe, it, expect } from 'vitest'
import { classifyFile, classifyAll } from '../lib/classify.mjs'

// Tiny inline fixture target — first-match-wins ordered rules.
const target = {
  rules: [
    [/^phase3\/qa_plan_final\.md$/, () => ({
      stageId: 'phase3',
      typeLabel: 'Final QA plan',
      agentHint: 'qa-plan-orchestrator',
      promptRef: 'phase3-final',
    })],
    [/^phase\d+\//, (match) => ({
      stageId: 'phaseN',
      typeLabel: `Phase artifact (${match[0]})`,
      agentHint: 'qa-plan-orchestrator',
      promptRef: 'phaseN',
    })],
    [/\.md$/, () => ({
      stageId: 'markdown',
      typeLabel: 'Generic markdown',
      agentHint: '',
      promptRef: '',
    })],
  ],
}

describe('classifyFile', () => {
  it('first-match-wins: a file matching both the specific and the generic phase rule takes the specific one', () => {
    const result = classifyFile('phase3/qa_plan_final.md', target)
    expect(result.stageId).toBe('phase3')
    expect(result.typeLabel).toBe('Final QA plan')
  })

  it('falls through to a later rule when an earlier one does not match', () => {
    const result = classifyFile('phase2/scratch.md', target)
    expect(result.stageId).toBe('phaseN')
  })

  it('returns the unclassified sentinel for a file matching no rule, without throwing', () => {
    expect(() => classifyFile('random/unrelated.bin', target)).not.toThrow()
    const result = classifyFile('random/unrelated.bin', target)
    expect(result).toEqual({
      stageId: 'unclassified',
      typeLabel: "Unclassified — needs a new rule in this target's config",
      agentHint: '',
      promptRef: '',
    })
  })

  it('fails loudly when a matching rule resolver throws', () => {
    const throwingTarget = {
      rules: [
        [/broken/, () => { throw new Error('boom') }],
        [/\.md$/, () => ({ stageId: 'markdown', typeLabel: 'md', agentHint: '', promptRef: '' })],
      ],
    }
    expect(() => classifyFile('broken.md', throwingTarget)).toThrow('boom')
  })
})

describe('classifyAll', () => {
  const fileRows = [
    { relPath: 'phase3/qa_plan_final.md', absPath: '/abs/phase3/qa_plan_final.md', size: 10, mtimeIso: '2026-01-01T00:00:00.000Z' },
    { relPath: 'phase2/scratch.md', absPath: '/abs/phase2/scratch.md', size: 5, mtimeIso: '2026-01-01T00:00:00.000Z' },
    { relPath: 'random/unrelated.bin', absPath: '/abs/random/unrelated.bin', size: 1, mtimeIso: '2026-01-01T00:00:00.000Z' },
  ]

  it('classifies every row, preserving original row fields', () => {
    const rows = classifyAll(fileRows, target, new Map())
    expect(rows).toHaveLength(3)
    expect(rows[0].relPath).toBe('phase3/qa_plan_final.md')
    expect(rows[0].stageId).toBe('phase3')
    expect(rows[2].stageId).toBe('unclassified')
  })

  it('applies a groundTruthMap override to replace stageId and carry its note forward', () => {
    const groundTruthMap = new Map([
      ['phase2/scratch.md', { stageId: 'phase2-override', note: 'manually reviewed as phase2' }],
    ])
    const rows = classifyAll(fileRows, target, groundTruthMap)
    const overridden = rows.find((r) => r.relPath === 'phase2/scratch.md')
    expect(overridden.stageId).toBe('phase2-override')
    expect(overridden.groundTruthNote).toBe('manually reviewed as phase2')

    const untouched = rows.find((r) => r.relPath === 'phase3/qa_plan_final.md')
    expect(untouched.stageId).toBe('phase3')
    expect(untouched.groundTruthNote).toBeUndefined()
  })

  it('treats an empty groundTruthMap as a no-op', () => {
    const rows = classifyAll(fileRows, target, new Map())
    expect(rows.every((r) => r.groundTruthNote === undefined)).toBe(true)
  })
})
