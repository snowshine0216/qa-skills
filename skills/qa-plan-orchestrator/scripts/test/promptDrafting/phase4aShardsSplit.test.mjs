// Batch-5 decomposition: phase4aShards.mjs (501 lines, module-only violation)
// splits into 5 domain leaves. This is the focused new-module test required
// before extraction (TDD red -> green) -- it imports each leaf from its own
// physical home (never through the old phase4aShards.mjs) and pins one
// behavior per leaf. The full behavioral surface stays covered by the
// existing phase4aShards.test.mjs / phase4aBreakdown.test.mjs /
// phase4aExhaustive.test.mjs / phase4aSections.test.mjs, repointed to the
// same new homes.
import { describe, it, expect } from 'vitest'
import { planPhase4aShards, PHASE4A_PRIMARY_DRAFTING_SLUG } from '../../lib/promptDrafting/phase4aShardPlanning.mjs'
import { countShardCandidateRows, estimateShardCandidateCount, SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD } from '../../lib/promptDrafting/phase4aShardEstimate.mjs'
import { disambiguateCrossShardTitles } from '../../lib/promptDrafting/phase4aTitleDisambiguation.mjs'
import { splitFragment, mergeNamedBlocks, mergePreRequisiteBlocks } from '../../lib/promptDrafting/phase4aFragmentMerge.mjs'
import { assemblePhase4aCandidateDraft, validateShardResults } from '../../lib/promptDrafting/phase4aAssembly.mjs'

const LEDGER = `## Scenario Units

| id | parent_capability | trigger | outcome | priority | source |
| --- | --- | --- | --- | --- | --- |
| S1 | Cap | user opens | renders | P1 | ref |
`

describe('phase4aShardPlanning.mjs (leaf)', () => {
  it('plans at least one shard for a ledger with a Scenario Units section', () => {
    const shards = planPhase4aShards(LEDGER)
    expect(shards.length).toBeGreaterThan(0)
    expect(shards[0].slug).toBe(PHASE4A_PRIMARY_DRAFTING_SLUG)
  })
  it('validateShardResults accepts a completed non-empty result', () => {
    const result = validateShardResults([{ status: 'completed', output: 'x', agentId: 'a' }], [{ slug: 's' }])
    expect(result.ok).toBe(true)
  })
})

describe('phase4aShardEstimate.mjs (leaf)', () => {
  it('counts candidate rows and estimates a volume', () => {
    expect(countShardCandidateRows('- one\n- two\n')).toBe(2)
    expect(estimateShardCandidateCount('- one\n', [])).toBeGreaterThanOrEqual(1)
    expect(SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD).toBe(200)
  })
})

describe('phase4aTitleDisambiguation.mjs (leaf)', () => {
  it('renames a title colliding across two fragments', () => {
    const frags = [
      { slug: 'a', body: '- <P1> Dup title\n    - step' },
      { slug: 'b', body: '- <P1> Dup title\n    - step' },
    ]
    const { renames } = disambiguateCrossShardTitles(frags)
    expect(renames.length).toBe(1)
  })
})

describe('phase4aFragmentMerge.mjs (leaf)', () => {
  it('splits a fragment into body/preReq/commonSetup and merges named blocks', () => {
    const split = splitFragment('- top bullet\n')
    expect(split.body).toContain('top bullet')
    const merged = mergeNamedBlocks([{ name: 'CS-1', lines: ['### CS-1', '- step'] }], 'Common Setup')
    expect(merged).toContain('CS-1')
    const { markdown } = mergePreRequisiteBlocks([])
    expect(markdown).toBe('')
  })
})

describe('phase4aAssembly.mjs (leaf)', () => {
  it('assembles a single fragment into a candidate draft', () => {
    const { markdown } = assemblePhase4aCandidateDraft(
      [{ slug: 's1', content: '- <P1> Only scenario\n    - step' }],
      { h1: '# Plan', metadataTable: '| k | v |' }
    )
    expect(markdown).toContain('Only scenario')
  })
})
