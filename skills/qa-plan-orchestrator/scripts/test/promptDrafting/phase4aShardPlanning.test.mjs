import { describe, it, expect } from 'vitest'
import { planPhase4aShards, PHASE4A_PRIMARY_DRAFTING_SLUG } from '../../lib/promptDrafting/phase4aShardPlanning.mjs'

const LEDGER = `## Scenario Units

| id | parent_capability | trigger | outcome | priority | source |
| --- | --- | --- | --- | --- | --- |
| S1 | Cap | user opens | renders | P1 | ref |
`

// Batch-5 fix (Finding 2): moved out of the phase4aShardsSplit.test.mjs aggregate so this
// leaf has its own mirrored test file (lib/promptDrafting/phase4aShardPlanning.mjs ->
// test/promptDrafting/phase4aShardPlanning.test.mjs). Assertion unchanged. (The aggregate's
// describe block also held a "validateShardResults accepts..." test, which actually
// exercises phase4aAssembly.mjs's export -- it moved to phase4aAssembly.test.mjs instead,
// to mirror its real physical home.)
describe('phase4aShardPlanning.mjs (batch-5 leaf)', () => {
  it('plans at least one shard for a ledger with a Scenario Units section', () => {
    const shards = planPhase4aShards(LEDGER)
    expect(shards.length).toBeGreaterThan(0)
    expect(shards[0].slug).toBe(PHASE4A_PRIMARY_DRAFTING_SLUG)
  })
})
