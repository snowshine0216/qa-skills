import { describe, it, expect } from 'vitest'
import { buildPhase4aShardDescription } from '../lib/phaseDescriptions/phase4aExhaustive.mjs'
import { ITERATES_GRAMMAR_LINE, APPLIES_TO_GRAMMAR_LINE } from '../lib/phaseDescriptions/iteratesGrammar.mjs'

const args = {
  featureId: 'FEAT1', runDir: '/r',
  shard: { slug: 'core', heading: 'Core Capability Families', sectionContent: '## Core Capability Families\nrows' },
  outputFragmentPath: '/r/drafts/qa_plan_phase4a_shard_core_r1.md',
}

describe('buildPhase4aShardDescription (flag-on exhaustive 4a)', () => {
  const p = buildPhase4aShardDescription(args)
  it('suppresses the budget directive and the state-ONCE / roll-up / bare-sampling mandates', () => {
    expect(p).not.toMatch(/PRIORITY BUDGET:/)
    expect(p).not.toMatch(/states its behavior ONCE/)
    expect(p).not.toMatch(/ROLL-UP BAN/)
    expect(p).not.toMatch(/BARE-SAMPLING BAN/)
  })
  it('mandates one candidate per spine value per repeated axis, value-only (no cross-product)', () => {
    expect(p).toMatch(/one candidate scenario per/i)
    expect(p).toMatch(/per spine dimension value/i)
    expect(p).toMatch(/no value.?surface cross-product/i)
    expect(p).toMatch(/distinct scenario title/i)   // titles must differ per value for unambiguous compress
  })
  it('renders the byte-pinned Iterates / Applies-to grammar from the shared constant', () => {
    expect(p).toContain(ITERATES_GRAMMAR_LINE)
    expect(p).toContain(APPLIES_TO_GRAMMAR_LINE)
  })
  it('scopes the shard to its ledger section and authors a FRAGMENT (no H1/JST)', () => {
    expect(p).toContain('Core Capability Families')
    expect(p).toContain(args.outputFragmentPath)
    expect(p).not.toMatch(/Journey Synthesis Table/)
    expect(p).toMatch(/do not author the H1 title/i)
  })
})
