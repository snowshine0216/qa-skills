import { describe, it, expect } from 'vitest'
import { buildPhase4aShardDescription, shardCommonSetupPrefix } from '../../lib/phaseDescriptions/phase4aExhaustive.mjs'
import { ITERATES_GRAMMAR_LINE, APPLIES_TO_GRAMMAR_LINE } from '../../lib/phaseDescriptions/iteratesGrammar.mjs'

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
  // Item 005 fix: the mandate is RELEVANCE-SCOPED — a baseline candidate per row, plus per-value
  // expansion ONLY on the row(s) genuinely relevant to a dimension. Expanding every value on
  // every row (the item-003 defect) is explicitly forbidden and the expected total scale is
  // stated so a shard agent can self-check.
  it('mandates a baseline candidate per row and scopes per-value expansion to genuinely relevant rows only', () => {
    expect(p).toMatch(/at least one candidate/i)
    expect(p).toMatch(/relevance-scoped/i)
    expect(p).toMatch(/genuinely relevant/i)
  })
  it('forbids repeating a row\'s behavior for a dimension it has nothing to do with', () => {
    expect(p).toMatch(/forbidden/i)
    expect(p).toMatch(/nothing to do with/i)
  })
  it('states the expected total exhaustive-drafting scale (~150-250 candidates) across the whole run', () => {
    expect(p).toMatch(/150-250/)
    expect(p).toMatch(/not thousands/i)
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
  // Item 005 live defect (HALT_PHASE4A_SHARD_COLLISION): five parallel shards each numbered
  // their Common Setup blocks locally (### CS-1, CS-2...) with different content, so the
  // assembler's dedup-or-halt fired on the SAME id meaning different things across shards.
  // Fix: every shard must namespace its CS ids with a prefix unique to that shard (derived
  // from its slug), both in the block header and in every scenario-bullet reference.
  it('namespaces Common Setup ids with a shard-unique prefix derived from the shard slug', () => {
    expect(p).toMatch(/CS-core-1/)
    expect(p).toMatch(/CS-core-N/i)
    expect(p).toMatch(/shard-unique/i)
    expect(p).not.toMatch(/### CS-N` blocks/)
  })
  it('warns that a bare CS-N id collides across shards and must not be used', () => {
    expect(p).toMatch(/bare/i)
    expect(p).toMatch(/collis/i)
  })
  it('states the exact fragment depths, indented setup rule, and real-validator preflight', () => {
    expect(p).toMatch(/indent 0.*subcategory/is)
    expect(p).toMatch(/indent 4.*scenario/is)
    expect(p).toMatch(/indent 8.*Applies to/is)
    expect(p).toMatch(/indent 12.*action/is)
    expect(p).toMatch(/indent 16.*expected/is)
    expect(p).toMatch(/Common Setup.*4 spaces/is)
    expect(p).toMatch(/validatePhase4aFragment/)
  })
})

describe('shardCommonSetupPrefix', () => {
  it('extracts a section-tagged "<tag>-p<N>" token from a "...-part-<N>-of-<M>" slug', () => {
    expect(shardCommonSetupPrefix('scenario-units-part-2-of-5')).toBe('su-p2')
    expect(shardCommonSetupPrefix('scenario-units-part-1-of-5')).toBe('su-p1')
  })
  it('falls back to the slug itself when there is no part-N-of-M suffix', () => {
    expect(shardCommonSetupPrefix('core')).toBe('core')
  })
  it('is deterministic and distinct across all five real BCIN-8337 shard slugs', () => {
    const slugs = [1, 2, 3, 4, 5].map((n) => `scenario-units-part-${n}-of-5`)
    const prefixes = slugs.map(shardCommonSetupPrefix)
    expect(new Set(prefixes).size).toBe(5)
  })

  // Adversarial ship-review finding: planPhase4aShards can shard TWO different sections in the
  // same run (the primary `scenario-units` and the conditional `acceptance-criteria-traceability`,
  // which joins whenever a ledger has an orphan AC row). Before this fix, shardCommonSetupPrefix
  // discarded which section a shard came from and kept only the numeric "part N" suffix, so
  // "scenario-units-part-1-of-3" and "acceptance-criteria-traceability-part-1-of-2" BOTH produced
  // the bare prefix "p1" — the exact cross-shard Common-Setup-id collision this function exists to
  // prevent, just reintroduced at the section boundary instead of the within-section boundary.
  it('does NOT collide across two different sharded sections with the same part number (cross-section collision, ship-review finding)', () => {
    const scenarioUnitsPart1 = shardCommonSetupPrefix('scenario-units-part-1-of-3')
    const acceptanceCriteriaPart1 = shardCommonSetupPrefix('acceptance-criteria-traceability-part-1-of-2')
    expect(scenarioUnitsPart1).not.toBe(acceptanceCriteriaPart1)
  })
})
